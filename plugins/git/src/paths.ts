/** The folder that a path is in. */
export function folderOf(path: string): string {
	return path.slice(0, Math.max(1, path.lastIndexOf("/")));
}

/** The last part of a path. */
export function nameOf(path: string): string {
	return path.slice(path.lastIndexOf("/") + 1);
}

/** Whether `path` is `folder` or in it. */
export function isWithin(path: string, folder: string): boolean {
	return path === folder || path.startsWith(`${folder}/`);
}

/**
 * The path as git writes it, for one in a folder that macOS keeps behind a link. An agent names a file as
 * `/tmp/file`, and git as `/private/tmp/file`.
 */
export function behindLink(path: string): string | undefined {
	return /^\/(?:tmp|var)\//.test(path) ? `/private${path}` : undefined;
}
