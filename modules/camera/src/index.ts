import { nativeModule, type PermissionResponse } from "sveltynx/module";
import View from "./native/CameraView.svelte";
import type { BarcodeScanningResult, BarcodeType, CameraViewComponent } from "./types.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";

const camera = nativeModule("Camera");

/** Shows the camera, and reads codes if `onbarcodescanned` is there. Give it a size. */
export const CameraView: CameraViewComponent = View;

export const getCameraPermissionsAsync = (): Promise<PermissionResponse> =>
	camera.callAsync("getPermissions");

/** Asks the user, unless they answered for good. Then only the phone's settings can change it. */
export const requestCameraPermissionsAsync = (): Promise<PermissionResponse> =>
	camera.callAsync("requestPermissions");

/** Reads the codes in a picture: a file, an address of the web, or an imported one. */
export const scanFromURLAsync = (
	url: string,
	barcodeTypes: BarcodeType[] = ["qr"],
): Promise<BarcodeScanningResult[]> => camera.callAsync("scanFromURL", url, barcodeTypes);
