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

export interface CameraViewProps {
	/** The camera to show. */
	facing?: CameraType;
	/** `false` turns the camera off. It also goes off when the page or the app is not in sight. */
	active?: boolean;
	/** The light of the back camera. */
	enableTorch?: boolean;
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

export type CameraViewComponent = Component<CameraViewProps>;
