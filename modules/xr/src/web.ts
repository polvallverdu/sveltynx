import { createSubscriber } from "svelte/reactivity";
import type {
	ImmersiveImageComponent,
	ImmersiveVideoComponent,
	PanelComponent,
	XR,
} from "./types.js";
import Image from "./web/ImmersiveImage.svelte";
import Video from "./web/ImmersiveVideo.svelte";
import PanelView from "./web/Panel.svelte";
import { webSessions } from "./web-session.js";

export type * from "./types.js";

const subscribe = createSubscriber((changed) => webSessions.watch(changed));

export const xr: XR = {
	/** Learnt after the page starts, as the browser answers asynchronously. False until then. */
	get isSupported() {
		return webSessions.isSupported;
	},
	get isImmersive() {
		subscribe();
		return webSessions.isImmersive;
	},
};

/** In WebXR where the browser has it; else a look-around view that follows dragging. */
export const ImmersiveVideo = Video as unknown as ImmersiveVideoComponent;
export const ImmersiveImage = Image as unknown as ImmersiveImageComponent;

/** A browser has no panels in space: its children stay on the page. */
export const Panel = PanelView as unknown as PanelComponent;
