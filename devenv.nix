{ config, lib, ... }: {
  # The skill of this repository, only in its checkouts: the Jade workspace imports this file too.
  pi.skills = lib.mkIf (config.devenv.root == toString ./.) {
    plugins-development = ./skills/plugins-development;
  };
}
