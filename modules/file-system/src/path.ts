/** Paths with `/`, as Node has them in `path.posix`. `paths.ts` uses them for addresses too. */
export function normalize(path: string): string {
	const isRooted = path.startsWith("/");
	const parts: string[] = [];
	for (const part of path.split("/")) {
		if (part === "..") {
			if (parts.length && parts[parts.length - 1] !== "..") parts.pop();
			else if (!isRooted) parts.push(part);
		} else if (part && part !== ".") parts.push(part);
	}
	const clean = parts.join("/");
	const end = clean && path.endsWith("/") ? "/" : "";
	if (isRooted) return `/${clean}${end}`;
	return clean + end || (path.endsWith("/") ? "./" : ".");
}

export const join = (...paths: string[]): string => normalize(paths.filter(Boolean).join("/"));

/** Where the last part starts and ends, without the slashes after it. */
function lastPart(path: string): [number, number] {
	let end = path.length;
	while (end > 1 && path[end - 1] === "/") end--;
	return [path.lastIndexOf("/", end - 1) + 1, end];
}

export function dirname(path: string): string {
	const [start] = lastPart(path);
	if (!start) return ".";
	if (start === 1) return "/";
	return start === 2 && path.startsWith("//") ? "//" : path.slice(0, start - 1);
}

export function basename(path: string, ending = ""): string {
	const [start, end] = lastPart(path);
	const name = path.slice(start, end).replace(/^\/$/, "");
	return ending && name !== ending && name.endsWith(ending) ? name.slice(0, -ending.length) : name;
}

export function extname(path: string): string {
	const name = basename(path);
	const dot = name.lastIndexOf(".");
	return dot > 0 && name !== ".." ? name.slice(dot) : "";
}

export interface ParsedPath {
	root: string;
	dir: string;
	base: string;
	ext: string;
	name: string;
}

export function parse(path: string): ParsedPath {
	const root = path.startsWith("/") ? "/" : "";
	const base = basename(path);
	const ext = extname(path);
	const [start] = lastPart(path);
	const dir = start > 1 ? path.slice(0, start - 1) : root;
	return { root, dir, base, ext, name: ext ? base.slice(0, -ext.length) : base };
}

/** Both from the root, as a phone's app has no folder that it is in. */
export function relative(from: string, to: string): string {
	const parts = (path: string) => normalize(`/${path}`).split("/").filter(Boolean);
	const [a, b] = [parts(from), parts(to)];
	let same = 0;
	while (same < a.length && same < b.length && a[same] === b[same]) same++;
	return [...a.slice(same).map(() => ".."), ...b.slice(same)].join("/");
}
