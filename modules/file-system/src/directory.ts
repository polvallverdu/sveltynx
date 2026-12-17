import { change, checkName, join, type Place } from "./address.js";
import { Entry } from "./entry.js";
import { File } from "./file.js";
import { call } from "./native.js";
import * as path from "./path.js";
import type {
	DirectoryCreateOptions,
	DirectoryInfo,
	WatchEvent,
	WatchOptions,
	WatchSubscription,
} from "./types.js";
import { watch } from "./watch.js";

/** A folder, which may not be there yet: `new Directory(Paths.document, "notes")`. */
export class Directory extends Entry {
	readonly isFolder = true;

	constructor(...places: Place[]) {
		super(places);
	}
	protected tidy(uri: string): string {
		return uri.endsWith("/") ? uri : `${uri}/`;
	}

	get parentDirectory(): Directory {
		return new Directory(change(this, path.dirname));
	}
	/** The bytes of all that is in it, or `null` if it is not there. */
	get size(): number | null {
		return this.stat(true).size;
	}

	create(options: DirectoryCreateOptions = {}): void {
		call("createDirectory", this.uri, { ...options });
	}
	/** Makes an empty file in it. Its name says what it is, so `_mimeType` is there only for Expo's. */
	createFile(name: string, _mimeType?: string | null): File {
		const file = new File(this, checkName(name));
		file.create();
		return file;
	}
	createDirectory(name: string): Directory {
		const directory = new Directory(this, checkName(name));
		directory.create();
		return directory;
	}

	listAsRecords(): { isDirectory: boolean; uri: string }[] {
		const found = call<{ name: string; isDirectory: boolean }[]>("list", this.uri);
		return found.map(({ name, isDirectory }) => ({
			isDirectory,
			uri: join(this, name) + (isDirectory ? "/" : ""),
		}));
	}
	list(): (Directory | File)[] {
		return this.listAsRecords().map(({ isDirectory, uri }) =>
			isDirectory ? new Directory(uri) : new File(uri),
		);
	}
	/**
	 * Tells each change to what is in the folder until `remove`, or until it is deleted or moved. iOS
	 * tells only that the folder changed.
	 */
	watch(
		callback: (event: WatchEvent<File | Directory>) => void,
		options: WatchOptions = {},
	): WatchSubscription {
		return watch(this.uri, callback, options, (uri, isDirectory) =>
			isDirectory ? new Directory(uri) : new File(uri),
		);
	}
	info(): DirectoryInfo {
		const { exists, isDirectory, size, modificationTime, creationTime } = this.stat(true);
		if (!exists || !isDirectory) return { exists: false };
		return {
			exists,
			uri: this.uri,
			files: call<{ name: string }[]>("list", this.uri).map(({ name }) => name),
			...(size !== null && { size }),
			...(modificationTime !== null && { modificationTime }),
			...(creationTime !== null && { creationTime }),
		};
	}
}
