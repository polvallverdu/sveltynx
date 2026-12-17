import * as path from "./path.js";

/** Anything that has an address: `File`, `Directory`, or a string. */
export type Place = string | { readonly uri: string };

const ADDRESS = /^([a-z][a-z\d+.-]*:\/\/[^/?#]*)([^?#]*)/i;

/** Marks what an address cannot have as it is. A name that looks marked already is marked again. */
export const encode = (text: string): string =>
	encodeURI(text).replace(/[?#]/g, encodeURIComponent);

export const decode = (text: string): string => {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
};

export const text = (place: Place): string => (typeof place === "string" ? place : place.uri);

/** The start and the path of an address such as `file:///a/b`, or nothing for a plain path. */
export function split(place: Place): { start: string; path: string } | undefined {
	const found = ADDRESS.exec(text(place));
	return found ? { start: found[1] as string, path: (found[2] as string) || "/" } : undefined;
}

/** Runs a function of `path.ts` on the path of an address, and gives an address back. */
export function change(place: Place, body: (path: string) => string): string {
	const address = split(place);
	return address ? address.start + encode(body(decode(address.path))) : body(text(place));
}

/** Runs a function of `path.ts` on the path of an address, for what is not an address. */
export const ask = <Value>(place: Place, body: (path: string) => Value): Value => {
	const address = split(place);
	return body(address ? decode(address.path) : text(place));
};

/** Puts names after an address or a path. What follows the first is plain text. */
export function join(first: Place = "", ...rest: Place[]): string {
	const address = split(first);
	const names = rest.map(text);
	if (address) return address.start + path.join(address.path, ...names.map(encode));
	return path.join(text(first), ...names);
}

/** Takes a plain path from the root too. */
export function toUri(place: string): string {
	if (split(place)) return place;
	if (place.startsWith("/")) return `file://${encode(path.normalize(place))}`;
	throw new TypeError(`A file needs an address such as file:///a/b.txt, and has "${place}"`);
}

/** One name in a folder. Anything else could lead out of it. */
export function checkName(name: string): string {
	if (!name || name === "." || name === ".." || /[/\0]/.test(name)) {
		throw new TypeError(`"${name}" is not a name for a file or a folder`);
	}
	return name;
}
