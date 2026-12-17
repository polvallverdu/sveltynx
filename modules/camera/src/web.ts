import { NativeError, type PermissionResponse, PermissionStatus } from "sveltynx/module";
import { getStream, readPicture } from "./browser.js";
import type { BarcodeScanningResult, BarcodeType, CameraViewComponent } from "./types.js";
import View from "./web/CameraView.svelte";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";

export const CameraView = View as unknown as CameraViewComponent;

const response = (status: PermissionStatus): PermissionResponse => ({
	status,
	granted: status === PermissionStatus.GRANTED,
	canAskAgain: status !== PermissionStatus.DENIED,
	expires: "never",
});

export async function getCameraPermissionsAsync(): Promise<PermissionResponse> {
	try {
		const { state } = await navigator.permissions.query({ name: "camera" as PermissionName });
		if (state === "prompt") return response(PermissionStatus.UNDETERMINED);
		return response(state);
	} catch {
		// Not every browser tells.
		return response(PermissionStatus.UNDETERMINED);
	}
}

export async function requestCameraPermissionsAsync(): Promise<PermissionResponse> {
	try {
		// A browser asks only by opening the camera.
		const stream = await getStream(true);
		for (const track of stream.getTracks()) track.stop();
		return response(PermissionStatus.GRANTED);
	} catch (error) {
		const before = await getCameraPermissionsAsync();
		if ((error as Error).name !== "NotAllowedError") return before;
		// Closing the question is no answer, and Chrome asks again.
		return before.granted ? response(PermissionStatus.DENIED) : before;
	}
}

const microphone = async (ask: boolean): Promise<PermissionResponse> => {
	try {
		if (ask) {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			for (const track of stream.getTracks()) track.stop();
			return response(PermissionStatus.GRANTED);
		}
		const { state } = await navigator.permissions.query({ name: "microphone" as PermissionName });
		return response(
			state === "prompt" ? PermissionStatus.UNDETERMINED : (state as PermissionStatus),
		);
	} catch {
		return response(ask ? PermissionStatus.DENIED : PermissionStatus.UNDETERMINED);
	}
};

export const getMicrophonePermissionsAsync = (): Promise<PermissionResponse> => microphone(false);
export const requestMicrophonePermissionsAsync = (): Promise<PermissionResponse> =>
	microphone(true);

export async function scanFromURLAsync(
	url: string,
	barcodeTypes: BarcodeType[] = ["qr"],
): Promise<BarcodeScanningResult[]> {
	let picture: ImageBitmap;
	try {
		const answer = await fetch(url);
		if (!answer.ok) throw new Error(`the server answered ${answer.status}`);
		picture = await createImageBitmap(await answer.blob());
	} catch (error) {
		throw new NativeError("ERR_PICTURE", `${url} could not be read: ${(error as Error).message}`);
	}
	try {
		return await readPicture(picture, barcodeTypes);
	} finally {
		picture.close();
	}
}
