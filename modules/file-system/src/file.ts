import { NativeError } from "sveltynx/module";
import { change, type Place } from "./address.js";
import { Directory } from "./directory.js";
import { Entry } from "./entry.js";
import type { FileHandle } from "./handle.js";
import { call, callAsync } from "./native.js";
import * as path from "./path.js";
import { DownloadTask, UploadTask } from "./tasks.js";
import type {
	DownloadOptions,
	DownloadTaskOptions,
	FileCreateOptions,
	FileDigestAlgorithm,
	FileInfo,
	FileMode,
	FileWriteOptions,
	InfoOptions,
	PickFileCanceledResult,
	PickFileOptions,
	PickMultipleFilesResult,
	PickSingleFileResult,
	UploadOptions,
	UploadResult,
	WatchEvent,
	WatchOptions,
	WatchSubscription,
} from "./types.js";
import { watch } from "./watch.js";

type Content = string | Uint8Array | ArrayBuffer;

/** A file, which may not be there yet: `new File(Paths.document, "notes", "today.txt")`. */
export class File extends Entry {
	readonly isFolder = false;

	constructor(...places: Place[]) {
		super(places);
	}
	protected tidy(uri: string): string {
		return uri.replace(/([^/])\/+$/, "$1");
	}

	get parentDirectory(): Directory {
		return new Directory(change(this, path.dirname));
	}
	override get name(): string {
		return (this.uri.startsWith("content:") && this.stat().name) || super.name;
	}
	/** With its dot. */
	get extension(): string {
		return path.extname(this.name);
	}
	/** In bytes. It is 0 if the file is not there. */
	get size(): number {
		return this.stat().size ?? 0;
	}
	/** What its name says it is, such as `image/png`, or an empty text. */
	get type(): string {
		return this.stat().type ?? "";
	}
	get modificationTime(): number | null {
		return this.stat().modificationTime;
	}
	get lastModified(): number | null {
		return this.modificationTime;
	}
	get creationTime(): number | null {
		return this.stat().creationTime;
	}
	/** It reads the whole file while the screen waits. `digest` does it without that. */
	get md5(): string | null {
		return this.exists ? call("digest", this.uri, "MD5") : null;
	}
	/** Android: an address under which another app can open the file. */
	get contentUri(): string {
		return call("contentUri", this.uri);
	}

	text(): Promise<string> {
		return callAsync("read", this.uri, "utf8");
	}
	textSync(): string {
		return call("read", this.uri, "utf8");
	}
	base64(): Promise<string> {
		return callAsync("read", this.uri, "base64");
	}
	base64Sync(): string {
		return call("read", this.uri, "base64");
	}
	bytes(): Promise<Uint8Array> {
		return callAsync("read", this.uri, "bytes");
	}
	bytesSync(): Uint8Array {
		return call("read", this.uri, "bytes");
	}
	async arrayBuffer(): Promise<ArrayBuffer> {
		const bytes = await this.bytes();
		return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
	}
	async json(): Promise<unknown> {
		return JSON.parse(await this.text());
	}

	/** Makes the file if it is not there. */
	write(content: Content, options: FileWriteOptions = {}): Promise<void> {
		const { encoding = "utf8", append = false } = options;
		return callAsync("write", this.uri, content, encoding, append);
	}
	writeSync(content: Content, options: FileWriteOptions = {}): void {
		const { encoding = "utf8", append = false } = options;
		call("write", this.uri, content, encoding, append);
	}
	/** Makes an empty file. */
	create(options: FileCreateOptions = {}): void {
		call("createFile", this.uri, { ...options });
	}

	info(options: InfoOptions = {}): FileInfo {
		const { exists, isDirectory, size, modificationTime, creationTime } = this.stat();
		if (!exists) return { exists: false };
		if (isDirectory) throw new NativeError("ERR_INVALID_TYPE_FILE", `${this.uri} is a folder`);
		return {
			exists,
			uri: this.uri,
			...(size !== null && { size }),
			...(modificationTime !== null && { modificationTime }),
			...(creationTime !== null && { creationTime }),
			...(options.md5 && { md5: call<string>("digest", this.uri, "MD5") }),
		};
	}
	/** In hexadecimal, with small letters. */
	digest(algorithm: FileDigestAlgorithm): Promise<string> {
		return callAsync("digest", this.uri, algorithm);
	}
	/** For reading and writing a large file in pieces. Close it when done. */
	open(mode?: FileMode): FileHandle {
		return call("open", this.uri, mode ?? (this.uri.startsWith("content:") ? "r" : "rw"));
	}

	/** Tells each change to the file until `remove`, or until it is deleted or moved. */
	watch(
		callback: (event: WatchEvent<File>) => void,
		options: WatchOptions = {},
	): WatchSubscription {
		return watch(this.uri, callback, options, (uri) => new File(uri));
	}

	upload(url: string, options?: UploadOptions): Promise<UploadResult> {
		return new UploadTask(this, url, options).uploadAsync();
	}
	createUploadTask(url: string, options?: UploadOptions): UploadTask {
		return new UploadTask(this, url, options);
	}
	/** Downloads to a file, or into a folder with the name that the server gives. */
	static async downloadFileAsync(
		url: string,
		destination: Directory | File,
		{ idempotent, ...options }: DownloadOptions = {},
	): Promise<File> {
		const task = new DownloadTask(url, destination, options, idempotent ?? false);
		// It is `null` only for one that was paused, and nobody can pause this one.
		return (await task.downloadAsync()) as File;
	}
	static createDownloadTask(
		url: string,
		destination: Directory | File,
		options?: DownloadTaskOptions,
	): DownloadTask {
		return new DownloadTask(url, destination, options);
	}

	/** Lets the user choose files, from other apps too. */
	static pickFileAsync(
		options: PickFileOptions & { multipleFiles: true },
	): Promise<PickMultipleFilesResult | PickFileCanceledResult>;
	static pickFileAsync(
		options?: PickFileOptions & { multipleFiles?: false },
	): Promise<PickSingleFileResult | PickFileCanceledResult>;
	static async pickFileAsync(
		options: PickFileOptions = {},
	): Promise<PickSingleFileResult | PickMultipleFilesResult | PickFileCanceledResult> {
		const { initialUri, mimeTypes = "*/*", multipleFiles = false } = options;
		const uris = await callAsync<string[]>("pick", {
			initialUri,
			mimeTypes: typeof mimeTypes === "string" ? [mimeTypes] : mimeTypes,
			multipleFiles,
		});
		const files = uris.map((uri) => new File(uri));
		const [first] = files;
		if (!first) return { result: null, canceled: true };
		return multipleFiles ? { result: files, canceled: false } : { result: first, canceled: false };
	}
}
