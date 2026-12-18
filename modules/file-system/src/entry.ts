import { NativeError } from "sveltynx/module";
import { ask, change, checkName, join, type Place, toUri } from "./address.js";
import { call, callAsync, type Stat } from "./native.js";
import * as path from "./path.js";
import type { RelocationOptions } from "./types.js";

/** What files and folders have in common. Nothing is read from the phone until it is asked for. */
export abstract class Entry {
	abstract readonly isFolder: boolean;
	#uri: string;

	constructor(places: Place[]) {
		this.#uri = this.tidy(toUri(join(...places)));
	}
	/** An address with a slash at its end is a folder's, and has none without it. */
	protected abstract tidy(uri: string): string;
	protected stat(deep = false): Stat {
		return call<Stat>("stat", this.uri, deep);
	}

	/** The address. Moving and renaming changes it. */
	get uri(): string {
		return this.#uri;
	}
	get name(): string {
		return ask(this, path.basename);
	}
	/** Whether it is there, and is what its class says. */
	get exists(): boolean {
		const { exists, isDirectory } = this.stat();
		return exists && isDirectory === this.isFolder;
	}

	/** A folder goes with all that is in it. */
	delete(): void {
		call("delete", this.uri);
	}
	/** Copies it into a folder, or to a new name. */
	async copy(destination: Entry, options: RelocationOptions = {}): Promise<void> {
		const source = this.uri;
		const target = await this.#asyncTarget(destination);
		return callAsync("copy", source, target, options.overwrite ?? false);
	}
	copySync(destination: Entry, options: RelocationOptions = {}): void {
		call("copy", this.uri, this.#target(destination), options.overwrite ?? false);
	}
	/** Moves it into a folder, or to a new name. Its `uri` changes. */
	async move(destination: Entry, options: RelocationOptions = {}): Promise<void> {
		const source = this.uri;
		const target = await this.#asyncTarget(destination);
		await callAsync("move", source, target, options.overwrite ?? false);
		this.#uri = target;
	}
	moveSync(destination: Entry, options: RelocationOptions = {}): void {
		const target = this.#target(destination);
		call("move", this.uri, target, options.overwrite ?? false);
		this.#uri = target;
	}
	/** Gives it another name in the same folder. */
	rename(name: string): void {
		const target = this.tidy(join(change(this, path.dirname), checkName(name)));
		call("move", this.uri, target, false);
		this.#uri = target;
	}

	async #asyncTarget(destination: Entry): Promise<string> {
		if (!destination.isFolder) return this.#target(destination);
		const { exists, isDirectory } = await callAsync<Stat>("stat", destination.uri, false);
		return this.#target(destination, exists && isDirectory);
	}

	#target(destination: Entry, folderExists?: boolean): string {
		if (!destination.isFolder) {
			if (!this.isFolder) return destination.uri;
			throw new NativeError("ERR_COPY_OR_MOVE_DIRECTORY_TO_FILE", "A folder cannot become a file");
		}
		// As `cp` does: into a folder that is there, and else the new folder itself.
		if (folderExists ?? destination.exists) return this.tidy(join(destination, this.name));
		if (this.isFolder) return destination.uri;
		throw new NativeError(
			"ERR_DESTINATION_DOES_NOT_EXIST",
			`There is no folder at ${destination.uri}`,
		);
	}

	toString(): string {
		return this.uri;
	}
	toJSON(): { uri: string } {
		return { uri: this.uri };
	}
}
