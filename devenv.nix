{ config, lib, ... }:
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

  # Writes the types that the SDK takes from Host, at the revision of packages/plugin-sdk/host.json.
  tasks."plugins:generate".exec = "bun run --filter @jade/plugin-sdk generate";
  tasks."plugins:generate".cwd = toString ./.;

  # The skill of this repository, only in its checkouts: the Jade workspace imports this file too.
  pi.skills = lib.mkIf (config.devenv.root == toString ./.) {
    plugins-development = ./skills/plugins-development;
  };
}
