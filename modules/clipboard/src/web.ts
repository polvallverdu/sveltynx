/// <reference lib="dom" />
import { NativeError, type Subscription } from "sveltynx/module";
import {
	bare,
	type ClipboardEvent,
	type ClipboardImage,
	type GetImageOptions,
	type GetStringOptions,
	type SetImageOptions,
	type SetStringOptions,
	StringFormat,
} from "./types.js";

export type { Subscription } from "sveltynx/module";
export type {
	ClipboardEvent,
	ClipboardImage,
	GetImageOptions,
	GetStringOptions,
	SetImageOptions,
	SetStringOptions,
} from "./types.js";
export { ContentType, StringFormat } from "./types.js";

const asError = (error: unknown) =>
	error instanceof DOMException && error.name === "NotAllowedError"
		? new NativeError("ERR_NO_PERMISSION", "The browser did not let the page use the clipboard")
		: error;

function clipboard(): Clipboard {
	if (typeof navigator !== "undefined" && navigator.clipboard) return navigator.clipboard;
	throw new NativeError(
		"ERR_CLIPBOARD_UNAVAILABLE",
		"The browser has no clipboard here. It needs a page that came over https",
	);
}

async function find(...types: string[]): Promise<Blob | undefined> {
	try {
		for (const item of await clipboard().read()) {
			const type = types.find((wanted) => item.types.includes(wanted));
			if (type) return await item.getType(type);
		}
	} catch (error) {
		throw asError(error);
	}
}

export async function getStringAsync({ preferredFormat }: GetStringOptions = {}): Promise<string> {
	if (preferredFormat === StringFormat.HTML) {
		const html = await find("text/html", "text/plain");
		return (await html?.text()) ?? "";
	}
	try {
		return await clipboard().readText();
	} catch (error) {
		throw asError(error);
	}
}

export async function setStringAsync(
	text: string,
	{ inputFormat }: SetStringOptions = {},
): Promise<boolean> {
	try {
		if (inputFormat === StringFormat.HTML) {
			const plain = new DOMParser().parseFromString(text, "text/html").body.textContent ?? "";
			const blob = (value: string, type: string) => new Blob([value], { type });
			await clipboard().write([
				new ClipboardItem({
					"text/html": blob(text, "text/html"),
					"text/plain": blob(plain, "text/plain"),
				}),
			]);
		} else if (navigator.clipboard) await navigator.clipboard.writeText(text);
		else return copyOldWay(text);
		return true;
	} catch (error) {
		throw asError(error);
	}
}

/** For pages without https, where a browser has no other way. */
function copyOldWay(text: string): boolean {
	const field = document.createElement("textarea");
	field.value = text;
	field.style.position = "fixed";
	field.style.opacity = "0";
	document.body.append(field);
	field.select();
	try {
		return document.execCommand("copy");
	} finally {
		field.remove();
	}
}

export const hasStringAsync = async (): Promise<boolean> =>
	(await find("text/plain", "text/html")) !== undefined;

export const getUrlAsync = async (): Promise<string | null> => onlyIos();
export const setUrlAsync = async (_url: string): Promise<void> => onlyIos();
export const hasUrlAsync = async (): Promise<boolean> => onlyIos();
const onlyIos = (): never => {
	throw new NativeError("ERR_UNAVAILABLE", "Only iOS keeps links apart. Use getStringAsync");
};

export async function getImageAsync(options: GetImageOptions): Promise<ClipboardImage | null> {
	const blob = await find("image/png", "image/jpeg");
	if (!blob) return null;
	const image = await createImageBitmap(blob);
	const canvas = document.createElement("canvas");
	canvas.width = image.width;
	canvas.height = image.height;
	canvas.getContext("2d")?.drawImage(image, 0, 0);
	return {
		data: canvas.toDataURL(`image/${options.format}`, options.jpegQuality ?? 1),
		size: { width: image.width, height: image.height },
	};
}

/** Browsers take only PNG, so it is made one. */
export async function setImageAsync(image: string, _options?: SetImageOptions): Promise<void> {
	const bytes = Uint8Array.from(atob(bare(image)), (char) => char.charCodeAt(0));
	const isPng = bytes[0] === 0x89;
	const toPng = async () => {
		const source = new Blob([bytes], isPng ? { type: "image/png" } : {});
		if (isPng) return source;
		const bitmap = await createImageBitmap(source);
		const canvas = document.createElement("canvas");
		canvas.width = bitmap.width;
		canvas.height = bitmap.height;
		canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
		return new Promise<Blob>((resolve, reject) =>
			canvas.toBlob((png) =>
				png ? resolve(png) : reject(new NativeError("ERR_COPY_FAILURE", "It is not a picture")),
			),
		);
	};
	try {
		// Safari wants the promise, as the tap that allows this does not last.
		await clipboard().write([new ClipboardItem({ "image/png": toPng() })]);
	} catch (error) {
		throw asError(error);
	}
}

export const hasImageAsync = async (): Promise<boolean> =>
	(await find("image/png", "image/jpeg")) !== undefined;

/** Browsers do not tell. */
export const addClipboardListener = (_listener: (event: ClipboardEvent) => void): Subscription => {
	throw new NativeError("ERR_UNAVAILABLE", "A browser does not tell when the clipboard changes");
};
export const removeClipboardListener = (subscription: Subscription): void => subscription.remove();
