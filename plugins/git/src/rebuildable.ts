/**
 * What devenv, its tasks and the installer of skills write, by its path in the worktree. A new worktree gets it again.
 *
 * Git names a folder in place of its files when everything inside of it is ignored, so some are here in both forms.
 */
const generated = new Set([
	".devenv.flake.nix",
	".editorconfig",
	".rustfmt.toml",
	".cargo/",
	".cargo/config.toml",
	".pre-commit-config.yaml",
	".pi/",
	".pi/mcp.json",
	".pi/extensions/",
	".agents/",
	".agents/skills/",
	"application/theme.json",
	"packages/icons/src/catalogue.json",
	"packages/icons/src/generated-names.ts",
]);

/** What a build, an installer or the system writes, by its name, in any folder. */
const names = new Set([
	".DS_Store",
	".devenv/",
	".direnv/",
	".nsh/",
	"dist/",
	"generated.ts",
	"node_modules/",
	"target/",
]);

/** The folders in which nobody keeps a repository of their own. */
export const cacheFolders = [...names].filter((name) => name.endsWith("/")).map((name) => name.slice(0, -1));

/**
 * Whether an ignored file or folder is one that comes back by itself. It is the list of `worktree_remove` of the Jade
 * workspace, and everything else counts as lost.
 */
export function isRebuildable(path: string): boolean {
	const parent = path.replace(/\/$/, "").lastIndexOf("/");

	return generated.has(path) || names.has(path.slice(parent + 1));
}
