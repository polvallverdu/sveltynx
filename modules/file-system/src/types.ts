/// <reference lib="dom" />
import type { Directory } from "./directory.js";
import type { File } from "./file.js";

export const EncodingType = { UTF8: "utf8", Base64: "base64" } as const;
export type EncodingType = (typeof EncodingType)[keyof typeof EncodingType];

export const FileMode = {
	ReadWrite: "rw",
	ReadOnly: "r",
	WriteOnly: "w",
	Append: "wa",
	Truncate: "wt",
} as const;
export type FileMode = (typeof FileMode)[keyof typeof FileMode];

export interface PathInfo {
	exists: boolean;
	/** `null` if there is nothing. */
	isDirectory: boolean | null;
}

export interface FileCreateOptions {
	/** Makes the folders above it too. */
	intermediates?: boolean;
	/** Without it, a file that is there already is an error. */
	overwrite?: boolean;
}
export interface DirectoryCreateOptions extends FileCreateOptions {
	/** Does nothing if the folder is there already. */
	idempotent?: boolean;
}
export interface RelocationOptions {
	/** Without it, something in that place already is an error. */
	overwrite?: boolean;
}
export interface FileWriteOptions {
	/** What a string is: text, or bytes in Base64. */
	encoding?: EncodingType;
	append?: boolean;
}
export interface InfoOptions {
	md5?: boolean;
}

export interface FileInfo {
	exists: boolean;
	uri?: string;
	/** In bytes. */
	size?: number;
	/** In milliseconds since 1970, as `creationTime`. */
	modificationTime?: number;
	/** Not on Android before 8. */
	creationTime?: number;
	md5?: string;
}
export interface DirectoryInfo {
	exists: boolean;
	uri?: string;
	size?: number;
	modificationTime?: number;
	creationTime?: number;
	/** The names in it. */
	files?: string[];
}

export type FileDigestAlgorithm = "MD5" | "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";

export interface PickFileOptions {
	/** Where the picker starts, as a `file://` directory on macOS or `content://` on Android. */
	initialUri?: string;
	/** Such as `application/pdf` or `image/*`. Everything without this. */
	mimeTypes?: string | string[];
	multipleFiles?: boolean;
}
export interface PickFileCanceledResult {
	result: null;
	canceled: true;
}
export interface PickSingleFileResult {
	result: File;
	canceled: false;
}
export interface PickMultipleFilesResult {
	result: File[];
	canceled: false;
}

export interface DownloadProgress {
	bytesWritten: number;
	/** -1 if the server does not tell. */
	totalBytes: number;
}
export interface DownloadOptions {
	headers?: Record<string, string>;
	/** Writes over a file that is there already. Without it that is an error. */
	idempotent?: boolean;
	onProgress?: (progress: DownloadProgress) => void;
	signal?: AbortSignal;
}
export interface DownloadTaskOptions {
	headers?: Record<string, string>;
	onProgress?: (progress: DownloadProgress) => void;
	signal?: AbortSignal;
}
/** What `DownloadTask.fromSavable` needs to go on, after a restart of the app too. */
export interface DownloadPauseState {
	url: string;
	fileUri: string;
	isDirectory: boolean;
	headers?: Record<string, string>;
	resumeData?: string;
}

export const UploadType = {
	/** The file is the whole body. */
	BINARY_CONTENT: 0,
	/** The file is a field of a form. */
	MULTIPART: 1,
} as const;
export type UploadType = (typeof UploadType)[keyof typeof UploadType];

export interface UploadProgress {
	bytesSent: number;
	totalBytes: number;
}
export interface UploadResult {
	body: string;
	status: number;
	headers: Record<string, string>;
}
export interface UploadOptions {
	/** `POST` without this. */
	httpMethod?: "POST" | "PUT" | "PATCH";
	/** `BINARY_CONTENT` without this. */
	uploadType?: UploadType;
	headers?: Record<string, string>;
	/** The name of the file's field in a form. `file` without this. */
	fieldName?: string;
	/** What the file is. Its name tells without this. */
	mimeType?: string;
	/** The other fields of the form. */
	parameters?: Record<string, string>;
	onProgress?: (progress: UploadProgress) => void;
	signal?: AbortSignal;
}

export type UploadTaskState = "idle" | "active" | "completed" | "cancelled" | "error";
export type DownloadTaskState = UploadTaskState | "paused";

export type { Directory, File };

/** What changed: `renamed` is also a move. */
export type WatchEventType = "created" | "modified" | "deleted" | "renamed";
export interface WatchEvent<Target> {
	type: WatchEventType;
	/** What changed. For `renamed`, where it was. */
	target: Target;
	/** The flags of Android's `FileObserver`, or of iOS. */
	nativeEventFlags?: number;
	/** Android: where it is after `renamed`. */
	newTarget?: Target;
}
export interface WatchOptions {
	/** Milliseconds a path's changes have to stop before they are told. */
	debounce?: number;
	/** The types to tell. All, without it. */
	events?: WatchEventType[];
}
export interface WatchSubscription {
	remove(): void;
}
