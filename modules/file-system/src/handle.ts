import { fileSystem } from "./native.js";

interface Members {
	/** Closes the file. `offset` and `size` are `null` after. */
	close(): void;
	/** Gives fewer bytes at the end of the file, and none after it. */
	readBytes(length: number): Promise<Uint8Array>;
	readBytesSync(length: number): Uint8Array;
	writeBytes(bytes: Uint8Array): Promise<void>;
	writeBytesSync(bytes: Uint8Array): void;
	/** Where the next read or write starts. It is `null` when closed. */
	offset: number | null;
	readonly size: number | null;
}

/** An open file, read and written from where `offset` is. `File.open` makes it. */
export const FileHandle = fileSystem.class<Members, []>("FileHandle");
export type FileHandle = InstanceType<typeof FileHandle>;
