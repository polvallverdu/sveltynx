import type { Component } from "svelte";

/** The kinds of code that the scanner reads, with Expo's names. */
export const BARCODE_TYPES = [
	"aztec",
	"codabar",
	"code39",
	"code93",
	"code128",
	"datamatrix",
	"ean8",
	"ean13",
	"itf14",
	"pdf417",
	"qr",
	"upc_a",
	"upc_e",
] as const;
export type BarcodeType = (typeof BARCODE_TYPES)[number];

export type CameraType = "back" | "front";

export interface Point {
	x: number;
	y: number;
}

export interface BarcodeBounds {
	origin: Point;
	size: { width: number; height: number };
}

export interface BarcodeScanningResult {
	type: BarcodeType;
	/** What the code says. */
	data: string;
	/**
	 * Its corners, around the code. In a `<CameraView>` they are from the view's top left corner, in
	 * CSS pixels, and from `scanFromURLAsync` in the picture's own pixels. Some kinds have none on iOS.
	 */
	cornerPoints: Point[];
	/** The box around the corners. */
	bounds: BarcodeBounds;
}

export interface BarcodeSettings {
	/** Fewer types are faster, and no other kind of code is taken for one. */
	barcodeTypes: BarcodeType[];
}

export type FlashMode = "off" | "on" | "auto";
export type CameraMode = "picture" | "video";
export type VideoQuality = "2160p" | "1080p" | "720p" | "480p";

export interface CameraPictureOptions {
	/** The JPEG's quality, from 0 to 1. 1 by default. */
	quality?: number;
	/**
	 * The most pixels that its longer side may have. A larger photo is made smaller. Without it the photo
	 * has all that the camera gives, which is several megabytes on many phones.
	 */
	maxSize?: number;
	/** Also gives the file's bytes in base64. */
	base64?: boolean;
	/** A front camera's photo as the preview showed it, mirrored. */
	mirror?: boolean;
}

export interface CameraCapturedPicture {
	/** A JPEG in the app's cache, standing as the phone stood. Move it to keep it. */
	uri: string;
	width: number;
	height: number;
	format: "jpg";
	base64?: string;
}

export interface CameraRecordingOptions {
	/** In seconds. The recording stops there, and the promise has the film. */
	maxDuration?: number;
	/** In bytes. */
	maxFileSize?: number;
}

export interface CameraView {
	/** Takes a photo. The view needs `mode="picture"`, the default. */
	takePictureAsync(options?: CameraPictureOptions): Promise<CameraCapturedPicture>;
	/**
	 * Records an MP4 until `stopRecording()`, a limit, or the camera going off, and gives it then. The
	 * view needs `mode="video"`. With sound, it needs the microphone's permission, unless `mute`.
	 */
	recordAsync(options?: CameraRecordingOptions): Promise<{ uri: string }>;
	stopRecording(): Promise<void>;
	/** Focuses on a place of the view, in CSS pixels from its top left corner. False if it could not. */
	focusAsync(point: Point): Promise<boolean>;
}

export interface CameraViewProps {
	/** The camera to show. */
	facing?: CameraType;
	/** `false` turns the camera off. It also goes off when the page or the app is not in sight. */
	active?: boolean;
	/** The light of the back camera. */
	enableTorch?: boolean;
	/** From 0, the widest, to 1, the closest the camera goes. */
	zoom?: number;
	/** The flash of the next photo. */
	flash?: FlashMode;
	/** What the camera is ready to take. Changing it restarts the camera. */
	mode?: CameraMode;
	/** Of the videos. Without it, the best the phone has. A phone without it takes the closest. */
	videoQuality?: VideoQuality;
	/** Records videos without sound, and without the microphone's permission. */
	mute?: boolean;
	/**
	 * The name of the app's own frame processor, a Kotlin or Swift class that looks at each picture.
	 * See the guide to the camera.
	 */
	frameProcessor?: string;
	/** What the frame processor returned. */
	onframeresult?: (result: Record<string, unknown>) => void;
	/** What `onbarcodescanned` gets. Without it, every type. */
	barcodeScannerSettings?: BarcodeSettings;
	/**
	 * A code came into sight. It is called once for each, and again if the code was out of sight for a
	 * second. Without it the pictures are not looked at.
	 */
	onbarcodescanned?: (code: BarcodeScanningResult) => void;
	/** The first picture is there. */
	oncameraready?: () => void;
	/** The camera did not start, such as without the permission. */
	onmounterror?: (error: { message: string }) => void;
	class?: string;
	style?: string;
}

export type CameraViewComponent = Component<CameraViewProps, CameraView>;
