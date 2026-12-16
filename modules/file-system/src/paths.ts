import { ask, change, join, type Place, split, text, toUri } from "./address.js";
import { Directory } from "./directory.js";
import { call, folders, type Stat } from "./native.js";
import * as path from "./path.js";
import type { PathInfo } from "./types.js";

/** The app's folders, and Node's `path` for addresses and plain paths. */
// biome-ignore lint/complexity/noStaticOnlyClass: apps that come from Expo may extend it
export class Paths {
	/** What the user would miss. The phone keeps it, and puts it in its backup. */
	static get document(): Directory {
		return new Directory(folders().document);
	}
	/** What can be made again. The phone may delete it when it needs the space. */
	static get cache(): Directory {
		return new Directory(folders().cache);
	}
	/** What came with the app. It can only be read. */
	static get bundle(): Directory {
		return new Directory(folders().bundle);
	}
	static get totalDiskSpace(): number {
		return call<{ total: number }>("space").total;
	}
	static get availableDiskSpace(): number {
		return call<{ available: number }>("space").available;
	}
	static info(...uris: string[]): PathInfo {
		const { exists, isDirectory } = call<Stat>("stat", toUri(join(...uris)), false);
		return { exists, isDirectory: exists ? isDirectory : null };
	}

	/** Puts names after a folder: `Paths.join(Paths.cache, "a b.txt")`. */
	static join(...places: Place[]): string {
		return join(...places);
	}
	static relative(from: Place, to: Place): string {
		const whole = (one: string) => one;
		return path.relative(ask(from, whole), ask(to, whole));
	}
	static isAbsolute(place: Place): boolean {
		return split(place) !== undefined || text(place).startsWith("/");
	}
	static normalize(place: Place): string {
		return change(place, path.normalize);
	}
	static dirname(place: Place): string {
		return change(place, path.dirname);
	}
	static basename(place: Place, ending?: string): string {
		return ask(place, (one) => path.basename(one, ending));
	}
	/** With its dot. */
	static extname(place: Place): string {
		return ask(place, path.extname);
	}
	static parse(place: Place): path.ParsedPath {
		return ask(place, path.parse);
	}
}
