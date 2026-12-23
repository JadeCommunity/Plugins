{ config, lib, ... }: {
  # toString keeps the path of this checkout, so the task also runs when the Jade workspace imports this file.
  tasks."plugins:test".exec = "bun install --frozen-lockfile && bun test";
  tasks."plugins:test".cwd = toString ./.;

  # The skill of this repository, only in its checkouts: the Jade workspace imports this file too.
  pi.skills = lib.mkIf (config.devenv.root == toString ./.) {
    plugins-development = ./skills/plugins-development;
  };
}
