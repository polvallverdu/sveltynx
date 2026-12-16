import { nativeModule } from "sveltynx/module";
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

const picker = nativeModule("ImagePicker");

async function open(method: string, options: ImagePickerOptions): Promise<ImagePickerResult> {
	const assets = await picker.callAsync<ImagePickerAsset[] | null>(method, check(options));
	return assets?.length ? { canceled: false, assets } : { canceled: true, assets: null };
}

/** Lets the user choose photos or videos. It needs no permission. */
export const launchImageLibraryAsync = (
	options: ImagePickerOptions = {},
): Promise<ImagePickerResult> => open("openLibrary", options);

/** Opens the camera. It asks for the permission if the app does not have it, and fails without. */
export const launchCameraAsync = (options: ImagePickerOptions = {}): Promise<ImagePickerResult> =>
	open("openCamera", options);

export const getCameraPermissionsAsync = (): Promise<CameraPermissionResponse> =>
	picker.callAsync("getCameraPermissions");
export const requestCameraPermissionsAsync = (): Promise<CameraPermissionResponse> =>
	picker.callAsync("requestCameraPermissions");

/** The picker works without this. On iOS it is for modules that read the whole library. */
export const getMediaLibraryPermissionsAsync = (
	writeOnly = false,
): Promise<MediaLibraryPermissionResponse> => picker.callAsync("getLibraryPermissions", writeOnly);
export const requestMediaLibraryPermissionsAsync = (
	writeOnly = false,
): Promise<MediaLibraryPermissionResponse> =>
	picker.callAsync("requestLibraryPermissions", writeOnly);
