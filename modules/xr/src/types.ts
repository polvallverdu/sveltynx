import type { VideoPlayer } from "@sveltynx/video";
import type { Component, Snippet } from "svelte";

/** How the picture is laid around the user: a large flat screen, the half in front, or all around. */
export type Projection = "flat" | "180" | "360";

/** Where the two eyes' pictures are in a frame. Side by side and top-bottom have the left eye first. */
export type Stereo = "mono" | "side-by-side" | "top-bottom";

export interface XR {
	/** Whether this device can open an immersive space. Fixed for the life of the app. */
	readonly isSupported: boolean;
	/** Whether a picture or a film is shown immersively now. Reactive. */
	readonly isImmersive: boolean;
}

interface ImmersiveProps {
	projection?: Projection;
	stereo?: Stereo;
	/** Shows it while true. The user can always leave, which sets it to false. */
	open?: boolean;
	/** The user or the system closed it. */
	onclose?: () => void;
	/** It could not be shown. `open` goes back to false. */
	onerror?: (error: { message: string }) => void;
}

export interface ImmersiveVideoProps extends ImmersiveProps {
	/** A player of `@sveltynx/video`. It plays on where it was, and the page still controls it. */
	player: VideoPlayer;
}

export interface ImmersiveImageProps extends ImmersiveProps {
	/** The address of the picture: https, a file, or one of the app's own. */
	src: string;
}

export interface PanelProps {
	/** Its size in space, in dp. 400 by 300 if not given. Ignored where it stays on the page. */
	width?: number;
	height?: number;
	/** Its place in metres from the middle of the app's own panel: right, up, towards the user. Without `x`, just right of it. */
	x?: number;
	y?: number;
	z?: number;
	class?: string;
	style?: string;
	children?: Snippet;
}

export type ImmersiveVideoComponent = Component<ImmersiveVideoProps, object, "open">;
export type ImmersiveImageComponent = Component<ImmersiveImageProps, object, "open">;
export type PanelComponent = Component<PanelProps>;
