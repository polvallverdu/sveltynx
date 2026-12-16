import { call, callAsync } from "./native.js";
import type { FileMode } from "./types.js";

/** An open file, read and written from where `offset` is. `File.open` makes it. */
export class FileHandle {
	#id: number | undefined;

	constructor(uri: string, mode: FileMode) {
		this.#id = call("open", uri, mode);
	}
	get #open(): number {
		if (this.#id === undefined) throw new Error("This file was closed");
		return this.#id;
	}
	close(): void {
		if (this.#id !== undefined) call("close", this.#id);
		this.#id = undefined;
	}
	/** Gives fewer bytes at the end of the file, and none after it. */
	async readBytes(length: number): Promise<Uint8Array> {
		return callAsync("readHandle", this.#open, length);
	}
	readBytesSync(length: number): Uint8Array {
		return call("readHandle", this.#open, length);
	}
	async writeBytes(bytes: Uint8Array): Promise<void> {
		return callAsync("writeHandle", this.#open, bytes);
	}
	writeBytesSync(bytes: Uint8Array): void {
		call("writeHandle", this.#open, bytes);
	}
	/** It is `null` when closed, and so is `size`. */
	get offset(): number | null {
		return this.#id === undefined ? null : call("offset", this.#id);
	}
	set offset(value: number | null) {
		call("seek", this.#open, value ?? 0);
	}
	get size(): number | null {
		return this.#id === undefined ? null : call("handleSize", this.#id);
	}
}
