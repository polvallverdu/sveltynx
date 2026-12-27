import type { VideoPlayer } from "@sveltynx/video";
import { createSubscriber } from "svelte/reactivity";
import { type NativeValue, nativeModule } from "sveltynx/module";
import { Sessions } from "./session.js";
import type { XR } from "./types.js";

const XRModule = nativeModule("XR");

type What = { video: VideoPlayer } | { image: string };

/** @internal What the components open through. */
export const sessions = new Sessions<What>({
	open: (token, what, projection, stereo) =>
		"video" in what
			? XRModule.callAsync(
					"openVideo",
					token,
					what.video as unknown as NativeValue,
					projection,
					stereo,
				)
			: XRModule.callAsync("openImage", token, what.image, projection, stereo),
	update: (token, projection, stereo) => XRModule.call("update", token, projection, stereo),
	close: (token) => XRModule.call("close", token),
});

let listening = false;
function listen(): void {
	if (listening || !XRModule.isAvailable) return;
	listening = true;
	XRModule.on<{ token: number; error?: string | null }>("closed", ({ token, error }) =>
		sessions.ended(token, error),
	);
}

let supported: boolean | undefined;
const subscribe = createSubscriber((changed) => sessions.watch(changed));

export const xr: XR = {
	get isSupported() {
		supported ??= XRModule.isAvailable && XRModule.call<boolean>("isSupported") === true;
		return supported;
	},
	get isImmersive() {
		subscribe();
		return sessions.isImmersive;
	},
};

/** @internal */
export const listenForClose = listen;

/** @internal Whether `<Panel>` can put its children in space. Asked by each one before it is drawn. */
export const hasPanels = (): boolean =>
	XRModule.isAvailable && XRModule.call<boolean>("hasPanels") === true;
