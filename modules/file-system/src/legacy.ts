/** The functions that `expo-file-system` had before its classes. They work with addresses. */
import { NativeError } from "sveltynx/module";
import { join } from "./address.js";
import { multipart } from "./multipart.js";
import { callAsync, folders, hasFolders, request, type Stat, Transfer } from "./native.js";

export const FileSystemUploadType = { BINARY_CONTENT: 0, MULTIPART: 1 } as const;
export type FileSystemUploadType = (typeof FileSystemUploadType)[keyof typeof FileSystemUploadType];
export const EncodingType = { UTF8: "utf8", Base64: "base64" } as const;
export type EncodingType = (typeof EncodingType)[keyof typeof EncodingType];

// An app that was built without the module must not fail as soon as it starts.
const places = hasFolders ? folders() : undefined;
export const documentDirectory: string | null = places?.document ?? null;
export const cacheDirectory: string | null = places?.cache ?? null;
export const bundleDirectory: string | null = places?.bundle ?? null;

export type FileInfo =
	| {
			exists: true;
			uri: string;
			size: number;
			isDirectory: boolean;
			/** In seconds since 1970. */
			modificationTime: number;
			md5?: string;
	  }
	| { exists: false; uri: string; isDirectory: false };

export async function getInfoAsync(
	uri: string,
	options: { md5?: boolean } = {},
): Promise<FileInfo> {
	const { exists, isDirectory, size, modificationTime } = await callAsync<Stat>("stat", uri, true);
	if (!exists) return { exists, uri, isDirectory: false };
	return {
		exists,
		uri,
		isDirectory,
		size: size ?? 0,
		modificationTime: (modificationTime ?? 0) / 1000,
		...(options.md5 && !isDirectory && { md5: await callAsync<string>("digest", uri, "MD5") }),
	};
}

export interface ReadingOptions {
	encoding?: EncodingType;
	/** With Base64: from which byte, and how many. */
	position?: number;
	length?: number;
}
export const readAsStringAsync = (uri: string, options: ReadingOptions = {}): Promise<string> =>
	callAsync("read", uri, options.encoding ?? "utf8", options.position, options.length);

export interface WritingOptions {
	encoding?: EncodingType;
	append?: boolean;
}
export const writeAsStringAsync = (
	uri: string,
	contents: string,
	options: WritingOptions = {},
): Promise<void> =>
	callAsync("write", uri, contents, options.encoding ?? "utf8", options.append ?? false);

export async function deleteAsync(
	uri: string,
	options: { idempotent?: boolean } = {},
): Promise<void> {
	if (options.idempotent && !(await callAsync<Stat>("stat", uri, false)).exists) return;
	await callAsync("delete", uri);
}

export interface RelocatingOptions {
	from: string;
	/** The new address itself, and not the folder for it. What is there is written over. */
	to: string;
}
export const moveAsync = ({ from, to }: RelocatingOptions): Promise<void> =>
	callAsync("move", from, to, true);
export const copyAsync = ({ from, to }: RelocatingOptions): Promise<void> =>
	callAsync("copy", from, to, true);

export const makeDirectoryAsync = (
	uri: string,
	options: { intermediates?: boolean } = {},
): Promise<void> =>
	callAsync("createDirectory", uri, {
		intermediates: options.intermediates,
		idempotent: options.intermediates,
	});

/** The names in a folder. */
export const readDirectoryAsync = async (uri: string): Promise<string[]> =>
	(await callAsync<{ name: string }[]>("list", uri)).map(({ name }) => name);

export const getFreeDiskStorageAsync = async (): Promise<number> =>
	(await callAsync<{ available: number }>("space")).available;
export const getTotalDiskCapacityAsync = async (): Promise<number> =>
	(await callAsync<{ total: number }>("space")).total;

/** Android: an address under which another app can open the file. */
export const getContentUriAsync = (uri: string): Promise<string> => callAsync("contentUri", uri);

export interface FileSystemHttpResult {
	headers: Record<string, string>;
	status: number;
	mimeType: string | null;
}
const withType = <Result extends { headers: Record<string, string> }>(result: Result) => ({
	...result,
	mimeType: result.headers["content-type"]?.replace(/;.*/, "").trim() || null,
});

export interface DownloadOptions {
	md5?: boolean;
	headers?: Record<string, string>;
}
export interface FileSystemDownloadResult extends FileSystemHttpResult {
	uri: string;
	md5?: string;
}
export interface DownloadProgressData {
	totalBytesWritten: number;
	totalBytesExpectedToWrite: number;
}
export interface DownloadPauseState {
	url: string;
	fileUri: string;
	options: DownloadOptions;
	resumeData?: string;
}

/** Keeps the answer whatever its status is, so look at `status`. */
export const downloadAsync = (
	url: string,
	fileUri: string,
	options: DownloadOptions = {},
): Promise<FileSystemDownloadResult> =>
	new DownloadResumable(url, fileUri, options).downloadAsync() as Promise<FileSystemDownloadResult>;

export class DownloadResumable {
	#transfer: Transfer | undefined;
	#running: Promise<unknown> | undefined;

	constructor(
		private readonly url: string,
		readonly fileUri: string,
		private readonly options: DownloadOptions = {},
		private readonly callback?: (progress: DownloadProgressData) => void,
		private resumeData?: string,
	) {}

	/** Gives `undefined` if it was paused or cancelled. */
	downloadAsync(): Promise<FileSystemDownloadResult | undefined> {
		const run = this.#download();
		this.#running = run;
		return run;
	}
	async #download(): Promise<FileSystemDownloadResult | undefined> {
		const transfer = new Transfer();
		this.#transfer = transfer;
		const { callback } = this;
		let answer: {
			resumeData: string | null;
			status: number;
			headers: Record<string, string>;
		};
		try {
			answer = await transfer.run(
				"download",
				{
					...request(this.url, this.options.headers),
					to: this.fileUri,
					isFolder: false,
					overwrite: true,
					anyStatus: true,
					resumeData: this.resumeData,
				},
				callback &&
					((totalBytesWritten, totalBytesExpectedToWrite) =>
						callback({ totalBytesWritten, totalBytesExpectedToWrite })),
			);
		} catch (error) {
			if (error instanceof NativeError && error.code === "ERR_CANCELED") return undefined;
			throw error;
		}
		this.resumeData = answer.resumeData ?? undefined;
		if (this.resumeData !== undefined) return undefined;
		const { status, headers } = answer;
		return {
			...withType({ status, headers }),
			uri: this.fileUri,
			...(this.options.md5 && { md5: await callAsync<string>("digest", this.fileUri, "MD5") }),
		};
	}
	async pauseAsync(): Promise<DownloadPauseState> {
		if (!this.#transfer) throw new Error("This download has not started");
		await this.#transfer.stop(true);
		await this.#running?.catch(() => {});
		return this.savable();
	}
	async resumeAsync(): Promise<FileSystemDownloadResult | undefined> {
		return this.downloadAsync();
	}
	async cancelAsync(): Promise<void> {
		await this.#transfer?.stop();
		if (this.resumeData) await callAsync("discard", this.resumeData);
		this.resumeData = undefined;
	}
	savable(): DownloadPauseState {
		return {
			url: this.url,
			fileUri: this.fileUri,
			options: this.options,
			...(this.resumeData && { resumeData: this.resumeData }),
		};
	}
}
export const createDownloadResumable = (
	url: string,
	fileUri: string,
	options?: DownloadOptions,
	callback?: (progress: DownloadProgressData) => void,
	resumeData?: string,
): DownloadResumable => new DownloadResumable(url, fileUri, options, callback, resumeData);

export interface FileSystemUploadOptions {
	uploadType?: FileSystemUploadType;
	headers?: Record<string, string>;
	httpMethod?: "POST" | "PUT" | "PATCH";
	fieldName?: string;
	mimeType?: string;
	parameters?: Record<string, string>;
}
export interface FileSystemUploadResult extends FileSystemHttpResult {
	body: string;
}
export interface UploadProgressData {
	totalBytesSent: number;
	totalBytesExpectedToSend: number;
}

export const uploadAsync = (
	url: string,
	fileUri: string,
	options: FileSystemUploadOptions = {},
): Promise<FileSystemUploadResult> =>
	new FileSystemUploadTask(url, fileUri, options).uploadAsync() as Promise<FileSystemUploadResult>;

export class FileSystemUploadTask {
	#transfer = new Transfer();

	constructor(
		private readonly url: string,
		private readonly fileUri: string,
		private readonly options: FileSystemUploadOptions = {},
		private readonly callback?: (progress: UploadProgressData) => void,
	) {}

	/** Gives `undefined` if it was cancelled. */
	async uploadAsync(): Promise<FileSystemUploadResult | undefined> {
		const { callback, options } = this;
		const { type: known, name } = await callAsync<Stat>("stat", this.fileUri, false);
		const type = options.mimeType ?? known ?? "application/octet-stream";
		const file = { uri: this.fileUri, name: name ?? join(this.fileUri).split("/").pop() ?? "file" };
		const body =
			options.uploadType === FileSystemUploadType.MULTIPART
				? multipart(file, type, options.fieldName, options.parameters)
				: { parts: [{ file: this.fileUri }], type };
		try {
			const result = await this.#transfer.run<{
				status: number;
				headers: Record<string, string>;
				body: string;
			}>(
				"upload",
				{
					...request(this.url, { "content-type": body.type, ...options.headers }),
					method: options.httpMethod ?? "POST",
					parts: body.parts,
				},
				callback &&
					((totalBytesSent, totalBytesExpectedToSend) =>
						callback({ totalBytesSent, totalBytesExpectedToSend })),
			);
			return withType(result);
		} catch (error) {
			if (error instanceof NativeError && error.code === "ERR_CANCELED") return undefined;
			throw error;
		}
	}
	cancelAsync(): Promise<void> {
		return this.#transfer.stop();
	}
}
export const createUploadTask = (
	url: string,
	fileUri: string,
	options?: FileSystemUploadOptions,
	callback?: (progress: UploadProgressData) => void,
): FileSystemUploadTask => new FileSystemUploadTask(url, fileUri, options, callback);
