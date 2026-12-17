import type { Subscription } from "sveltynx/module";
import { join } from "./address.js";
import { Directory } from "./directory.js";
import { File } from "./file.js";
import { multipart } from "./multipart.js";
import { abortError, callAsync, request, Transfer } from "./native.js";
import {
	type DownloadPauseState,
	type DownloadProgress,
	type DownloadTaskOptions,
	type DownloadTaskState,
	type UploadOptions,
	type UploadProgress,
	type UploadResult,
	type UploadTaskState,
	UploadType,
} from "./types.js";

/** What downloads and uploads have in common: a state, listeners, and a way to stop. */
abstract class Task<Progress, State extends string> {
	protected transfer = new Transfer();
	#listeners = new Set<(progress: Progress) => void>();
	#state: State | "idle" | "active" | "completed" | "cancelled" | "error" = "idle";

	get state(): State {
		return this.#state as State;
	}
	protected set state(state: State | "active" | "completed" | "cancelled" | "error") {
		this.#state = state;
	}

	addListener(_event: "progress", listener: (progress: Progress) => void): Subscription {
		const own = (progress: Progress) => listener(progress);
		this.#listeners.add(own);
		return { remove: () => void this.#listeners.delete(own) };
	}
	protected tell(progress: Progress): void {
		for (const listener of [...this.#listeners]) listener(progress);
	}
	protected need(state: State | "idle", method: string): void {
		if (this.#state !== state) {
			throw new Error(`${method}() needs a task that is ${state}, and this one is ${this.#state}`);
		}
	}

	cancel(): void {
		if (this.#state !== "idle" && this.#state !== "active" && this.#state !== "paused") return;
		this.#state = "cancelled";
		void this.transfer.stop();
	}

	/** Runs it, and keeps `state` right however it ends. */
	protected async watch<Answer>(
		signal: AbortSignal | undefined,
		body: () => Promise<Answer>,
	): Promise<Answer> {
		if (signal?.aborted) {
			this.#state = "cancelled";
			throw abortError(signal.reason);
		}
		this.#state = "active";
		const abort = () => this.cancel();
		signal?.addEventListener("abort", abort);
		try {
			return await body();
		} catch (error) {
			if (signal?.aborted) throw abortError(signal.reason);
			if ((this.state as string) === "cancelled") throw abortError("The transfer was cancelled");
			this.#state = "error";
			throw error;
		} finally {
			signal?.removeEventListener("abort", abort);
		}
	}
	/** Stops it, if it runs, and lets its native object go. */
	release(): void {
		this.transfer.release();
	}
}

/** Sends a file, read from the disk while it is sent. `File.createUploadTask` makes it. */
export class UploadTask extends Task<UploadProgress, UploadTaskState> {
	constructor(
		private readonly file: File,
		private readonly url: string,
		private readonly options: UploadOptions = {},
	) {
		super();
		if (options.onProgress) this.addListener("progress", options.onProgress);
	}

	uploadAsync(): Promise<UploadResult> {
		this.need("idle", "uploadAsync");
		const { httpMethod = "POST", uploadType, headers, signal } = this.options;
		return this.watch(signal, async () => {
			const type = this.options.mimeType || this.file.type || "application/octet-stream";
			const body =
				uploadType === UploadType.MULTIPART
					? multipart(this.file, type, this.options.fieldName, this.options.parameters)
					: { parts: [{ file: this.file.uri }], type };
			const result = await this.transfer.run<UploadResult>(
				"upload",
				{
					...request(this.url, withType(headers, body.type)),
					method: httpMethod,
					parts: body.parts,
				},
				(bytesSent, totalBytes) => this.tell({ bytesSent, totalBytes }),
			);
			this.state = "completed";
			return result;
		});
	}
}

const withType = (headers: Record<string, string> = {}, type: string) =>
	Object.keys(headers).some((name) => name.toLowerCase() === "content-type")
		? headers
		: { ...headers, "content-type": type };

/** Downloads to a file, and can stop and go on. `File.createDownloadTask` makes it. */
export class DownloadTask extends Task<DownloadProgress, DownloadTaskState> {
	#resumeData: string | undefined;
	#running: Promise<unknown> | undefined;

	constructor(
		private readonly url: string,
		private readonly destination: File | Directory,
		private readonly options: DownloadTaskOptions = {},
		private readonly overwrite = false,
	) {
		super();
		if (options.onProgress) this.addListener("progress", options.onProgress);
	}

	/** Gives the file, or `null` if it was paused. */
	downloadAsync(): Promise<File | null> {
		this.need("idle", "downloadAsync");
		return this.#run();
	}
	resumeAsync(): Promise<File | null> {
		this.need("paused", "resumeAsync");
		return this.#run();
	}
	/** Keeps what came so far. What `downloadAsync` gave ends with `null`. */
	pause(): void {
		this.need("active", "pause");
		void this.transfer.stop(true);
	}
	async pauseAsync(): Promise<void> {
		this.pause();
		await this.#running?.catch(() => {});
	}

	#run(): Promise<File | null> {
		const { headers, signal } = this.options;
		const isFolder = this.destination.isFolder;
		this.transfer = new Transfer();
		const run = this.watch(signal, async () => {
			const { name, resumeData } = await this.transfer.run<{
				name: string | null;
				resumeData: string | null;
			}>(
				"download",
				{
					...request(this.url, headers),
					to: this.destination.uri,
					isFolder,
					overwrite: this.overwrite,
					resumeData: this.#resumeData,
				},
				(bytesWritten, totalBytes) => this.tell({ bytesWritten, totalBytes }),
			);
			// It was cancelled after it was paused.
			if (this.state === "cancelled") throw abortError();
			this.#resumeData = resumeData ?? undefined;
			this.state = resumeData === null ? "completed" : "paused";
			if (name === null) return null;
			return new File(isFolder ? join(this.destination, name) : this.destination);
		});
		this.#running = run;
		return run;
	}

	override cancel(): void {
		if (this.state === "paused" && this.#resumeData) void callAsync("discard", this.#resumeData);
		super.cancel();
	}

	/** What a paused one needs to go on later, as JSON can hold it. */
	savable(): DownloadPauseState {
		this.need("paused", "savable");
		return {
			url: this.url,
			fileUri: this.destination.uri,
			isDirectory: this.destination.isFolder,
			...(this.options.headers && { headers: this.options.headers }),
			...(this.#resumeData && { resumeData: this.#resumeData }),
		};
	}
	static fromSavable(state: DownloadPauseState, options: DownloadTaskOptions = {}): DownloadTask {
		if (!state.resumeData) throw new Error("This download was not paused, so it cannot go on");
		const place = state.isDirectory ? new Directory(state.fileUri) : new File(state.fileUri);
		const headers = { ...state.headers, ...options.headers };
		const task = new DownloadTask(state.url, place, { ...options, headers });
		task.#resumeData = state.resumeData;
		task.state = "paused";
		return task;
	}
}
