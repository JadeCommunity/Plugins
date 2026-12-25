{ config, lib, pkgs, ... }:
let
  # The Jade workspace imports this file without the devenv.yaml beside it, so without the profiles of the Nix repository.
  # What needs them, and what the workspace must not run, applies only in this repository.
  isRepository = config.devenv.root == toString ./.;

  # A C compiler for wasm32-wasip2, in the layout of the WASI SDK, as in the devenv.nix of Host. It compiles the QuickJS of
  # jade-runner, which the tests run plugins in.
  wasiCompiler = pkgs.runCommand "wasi-compiler" { } ''
    mkdir -p $out/bin $out/share/wasi-sysroot/include
    ln -s ${lib.getExe' pkgs.llvmPackages.clang-unwrapped "clang"} $out/bin/clang
    ln -s ${lib.getExe' pkgs.llvmPackages.llvm "llvm-ar"} $out/bin/ar
    ln -s ${pkgs.pkgsCross.wasi32.wasilibc.dev}/include/wasm32-wasip1 $out/share/wasi-sysroot/include/wasm32-wasip2
  '';
in
{
  # Every check that a commit needs. toString keeps the path of this checkout, so the tasks also run when the Jade
  # workspace imports this file.
  tasks."plugins:format".exec = "node_modules/.bin/oxfmt --check .";
  tasks."plugins:format".cwd = toString ./.;

  tasks."plugins:lint".exec = "node_modules/.bin/oxlint --deny-warnings";
  tasks."plugins:lint".cwd = toString ./.;

  # The first run at a revision of Host fetches it, to compare the generated types with it.
  tasks."plugins:check".exec = "bun run check";
  tasks."plugins:check".cwd = toString ./.;

  tasks."plugins:test".exec = "bun test";
  tasks."plugins:test".cwd = toString ./.;
  tasks."plugins:test".after = [ "plugins:runner" ];

  # Bundles the server side of each plugin into its dist/server.js, with its tsdown.config.ts.
  tasks."plugins:build".exec = "bun run build";
  tasks."plugins:build".cwd = toString ./.;

  # Makes the files of a release in dist/release: an archive of each default plugin, the source maps and their hashes. With
  # --input tag=v0.1.0 it fails when that is not the version of the plugins.
  tasks."plugins:archives".exec = "bun scripts/make-archives.ts";
  tasks."plugins:archives".cwd = toString ./.;
  tasks."plugins:archives".after = [ "plugins:build" ];
  tasks."plugins:archives".showOutput = true;

  # Writes the types that the SDK takes from Host, at the revision of packages/plugin-sdk/host.json.
  tasks."plugins:generate".exec = "bun run --filter @jade/plugin-sdk generate";
  tasks."plugins:generate".cwd = toString ./.;

  # Writes what the plugin does into the steps of a recording that have no `expect` yet or another one, with
  # --input recording=plugins/pi/recordings/cancel.jsonl.
  tasks."plugins:expect".exec = "bun scripts/write-expected.ts";
  tasks."plugins:expect".cwd = toString ./.;
  tasks."plugins:expect".showOutput = true;

  # Builds the runner of Host at that revision, for the tests. It does nothing when the runner is there already.
  tasks."plugins:runner".exec = "bun run --filter @jade/plugin-sdk runner";
  tasks."plugins:runner".cwd = toString ./.;

  languages.rust = lib.mkIf isRepository { targets = [ "wasm32-wasip2" ]; };

  # The condition is around the whole set, because a variable without a value fails every shell, as in the Jade workspace.
  env = lib.mkIf isRepository { WASI_SDK = "${wasiCompiler}"; };

  # The skill of this repository, only in its checkouts: the Jade workspace imports this file too.
  pi.skills = lib.mkIf isRepository {
    plugins-development = ./skills/plugins-development;
  };
}
