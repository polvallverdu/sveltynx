/// <reference lib="dom" />
import type { PermissionResponse } from "sveltynx/module";

export type CameraPermissionResponse = PermissionResponse;
export interface MediaLibraryPermissionResponse extends PermissionResponse {
	/** iOS: whether the app sees all photos, or only those the user chose. */
	accessPrivileges?: "all" | "limited" | "none";
}

export type MediaType = "images" | "videos";
/** @deprecated Use `"images"`, `"videos"`, or a list of them. */
export const MediaTypeOptions = { All: "All", Videos: "Videos", Images: "Images" } as const;
export type MediaTypeOptions = (typeof MediaTypeOptions)[keyof typeof MediaTypeOptions];

export const CameraType = { back: "back", front: "front" } as const;
export type CameraType = (typeof CameraType)[keyof typeof CameraType];

export const UIImagePickerControllerQualityType = {
	High: 0,
	Medium: 1,
	Low: 2,
	VGA640x480: 3,
	IFrame1280x720: 4,
	IFrame960x540: 5,
} as const;
export type UIImagePickerControllerQualityType =
	(typeof UIImagePickerControllerQualityType)[keyof typeof UIImagePickerControllerQualityType];

export const UIImagePickerPresentationStyle = {
	FULL_SCREEN: "fullScreen",
	PAGE_SHEET: "pageSheet",
	FORM_SHEET: "formSheet",
	CURRENT_CONTEXT: "currentContext",
	OVER_FULL_SCREEN: "overFullScreen",
	OVER_CURRENT_CONTEXT: "overCurrentContext",
	POPOVER: "popover",
	AUTOMATIC: "automatic",
} as const;
export type UIImagePickerPresentationStyle =
	(typeof UIImagePickerPresentationStyle)[keyof typeof UIImagePickerPresentationStyle];

export const UIImagePickerPreferredAssetRepresentationMode = {
	Automatic: "automatic",
	Compatible: "compatible",
	Current: "current",
} as const;
export type UIImagePickerPreferredAssetRepresentationMode =
	(typeof UIImagePickerPreferredAssetRepresentationMode)[keyof typeof UIImagePickerPreferredAssetRepresentationMode];

export interface ImagePickerOptions {
	/** Pictures without this. With both, the camera takes a photo on Android. */
	mediaTypes?: MediaType | MediaType[] | MediaTypeOptions;
	/**
	 * From 0 to 1. Without it, or with 1, the app gets the file as it is, which may be HEIC. With
	 * less, a photo is made a smaller JPEG. PNG and GIF stay as they are.
	 */
	quality?: number;
	/** Gives the picture in Base64 too. `uri` is better for showing and uploading it. */
	base64?: boolean;
	/** Gives what the camera noted in the picture. */
	exif?: boolean;
	allowsMultipleSelection?: boolean;
	/** The most that can be chosen at once. 0 is as many as the phone allows. */
	selectionLimit?: number;
	/** Numbers what the user chooses, and gives it in that order. */
	orderedSelection?: boolean;
	/** Lets the user crop. iOS only: Android has no screen for it, and this throws there. */
	allowsEditing?: boolean;
	cameraType?: CameraType;
	/** The longest video that the camera takes, in seconds. */
	videoMaxDuration?: number;
	/** Android: which tab the picker opens with. */
	defaultTab?: "photos" | "albums";
	/** Android: the old picker, which shows other apps' folders too. */
	legacy?: boolean;
	/** iOS: how good a video of the camera is, or one that was cropped. */
	videoQuality?: UIImagePickerControllerQualityType;
	/** iOS: how the picker opens. */
	presentationStyle?: UIImagePickerPresentationStyle;
	/** iOS: `compatible` makes JPEG of HEIC, and H.264 of HEVC. */
	preferredAssetRepresentationMode?: UIImagePickerPreferredAssetRepresentationMode;
}

export interface ImagePickerAsset {
	/**
	 * Where the file is: a `file://` address in the app's cache, or a `blob:` one on the website. An
	 * `<image>` shows it. To upload it from the phone, use
	 * `formData.append("photo", { uri, name: fileName, type: mimeType })`.
	 */
	uri: string;
	/** Its id in the phone's library, if the phone tells. */
	assetId?: string | null;
	width: number;
	height: number;
	type?: "image" | "video" | null;
	fileName?: string | null;
	/** In bytes. */
	fileSize?: number;
	mimeType?: string;
	base64?: string | null;
	exif?: Record<string, unknown> | null;
	/** A video's, in milliseconds. */
	duration?: number | null;
	/** The website only: what to append to a `FormData` there. */
	file?: File;
}

export interface ImagePickerSuccessResult {
	canceled: false;
	assets: ImagePickerAsset[];
}
export interface ImagePickerCanceledResult {
	canceled: true;
	assets: null;
}
export type ImagePickerResult = ImagePickerSuccessResult | ImagePickerCanceledResult;
