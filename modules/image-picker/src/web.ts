import { NativeError, Permission, PermissionStatus } from "sveltynx/module";
import { check } from "./options.js";
import type {
	CameraPermissionResponse,
	ImagePickerAsset,
	ImagePickerOptions,
	ImagePickerResult,
	MediaLibraryPermissionResponse,
} from "./types.js";

export { PermissionStatus } from "sveltynx/module";
export * from "./types.js";

const KINDS = { images: "image/*", videos: "video/*" };

/** A browser's own file window, as in Expo. Phones open the camera if `capture` is there. */
async function open(options: ImagePickerOptions, capture?: string): Promise<ImagePickerResult> {
	const { mediaTypes, allowsMultipleSelection, allowsEditing, selectionLimit } = check(options);
	if (allowsEditing) throw new NativeError("ERR_UNAVAILABLE", "A browser cannot crop a picture");
	const input = document.createElement("input");
	input.type = "file";
	input.accept = mediaTypes.map((type) => KINDS[type]).join(",");
	input.multiple = allowsMultipleSelection ?? false;
	input.style.display = "none";
	if (capture) input.setAttribute("capture", capture);
	// Safari forgets one that is not in the page.
	document.body.append(input);
	try {
		await new Promise<void>((resolve) => {
			input.onchange = () => resolve();
			input.oncancel = () => resolve();
			input.click();
		});
		const files = [...(input.files ?? [])].slice(0, selectionLimit || undefined);
		if (!files.length) return { canceled: true, assets: null };
		const assets = await Promise.all(files.map((file) => toAsset(file, options.base64)));
		return { canceled: false, assets };
	} finally {
		input.remove();
	}
}

async function toAsset(file: File, base64 = false): Promise<ImagePickerAsset> {
	const uri = URL.createObjectURL(file);
	const isVideo = file.type.startsWith("video/");
	return {
		uri,
		type: isVideo ? "video" : "image",
		fileName: file.name,
		fileSize: file.size,
		mimeType: file.type,
		file,
		...(await (isVideo ? measureVideo(uri) : measureImage(uri))),
		...(base64 && { base64: await toBase64(file) }),
	};
}

/** 0 for what the browser cannot show, such as HEIC in most of them. */
const measureImage = (uri: string) =>
	new Promise<{ width: number; height: number }>((resolve) => {
		const image = new Image();
		image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
		image.onerror = () => resolve({ width: 0, height: 0 });
		image.src = uri;
	});

const measureVideo = (uri: string) =>
	new Promise<{ width: number; height: number; duration: number }>((resolve) => {
		const video = document.createElement("video");
		video.preload = "metadata";
		video.onloadedmetadata = () =>
			resolve({
				width: video.videoWidth,
				height: video.videoHeight,
				duration: video.duration * 1000,
			});
		video.onerror = () => resolve({ width: 0, height: 0, duration: 0 });
		video.src = uri;
	});

const toBase64 = (file: File) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});

export const launchImageLibraryAsync = (
	options: ImagePickerOptions = {},
): Promise<ImagePickerResult> => open(options);

export const launchCameraAsync = (options: ImagePickerOptions = {}): Promise<ImagePickerResult> =>
	open(options, options.cameraType === "front" ? "user" : "environment");

/** The browser asks by itself, so there is nothing to ask for before. */
const granted = async () => ({
	status: PermissionStatus.GRANTED,
	granted: true,
	canAskAgain: true,
	expires: "never" as const,
});
export const getCameraPermissionsAsync = (): Promise<CameraPermissionResponse> => granted();
export const requestCameraPermissionsAsync = (): Promise<CameraPermissionResponse> => granted();
export const getMediaLibraryPermissionsAsync = (
	_writeOnly?: boolean,
): Promise<MediaLibraryPermissionResponse> => granted();
export const requestMediaLibraryPermissionsAsync = (
	_writeOnly?: boolean,
): Promise<MediaLibraryPermissionResponse> => granted();

/** The permission to use the camera. Read `granted` or `current` in a component, and call `request()`. */
export class CameraPermission extends Permission<CameraPermissionResponse> {
	constructor() {
		super({ get: getCameraPermissionsAsync, request: requestCameraPermissionsAsync });
	}
}

/** The permission to read the photos, or only to add them with `writeOnly`. The picker works without it. */
export class MediaLibraryPermission extends Permission<MediaLibraryPermissionResponse> {
	constructor(writeOnly = false) {
		super({
			get: () => getMediaLibraryPermissionsAsync(writeOnly),
			request: () => requestMediaLibraryPermissionsAsync(writeOnly),
		});
	}
}
