import { Sessions } from "./session.js";
import { hasImmersiveVR, type Source, Viewer } from "./viewer.js";

export type WebWhat = { video: unknown } | { image: string };

let viewer: { token: number; viewer: Viewer } | undefined;

class WebSessions extends Sessions<WebWhat> {
	/** Whether the browser has WebXR's immersive VR. False until it answers. */
	isSupported = false;
}

/** The `<video>` of a player of `@sveltynx/video` in the browser. */
function sourceOf(what: WebWhat): Source {
	if ("image" in what) return { image: what.image };
	const video = (what.video as { video?: HTMLVideoElement } | null)?.video;
	if (!(video instanceof HTMLVideoElement)) throw new Error("The player has no video element here");
	return { video };
}

export const webSessions: WebSessions = new WebSessions({
	open: async (token, what, projection, stereo) => {
		viewer?.viewer.close();
		const made = new Viewer(
			sourceOf(what),
			projection,
			stereo,
			() => webSessions.ended(token),
			(message) => webSessions.ended(token, message),
		);
		viewer = { token, viewer: made };
		await made.open(webSessions.isSupported);
	},
	update: (token, projection, stereo) => {
		if (viewer?.token === token) viewer.viewer.update(projection, stereo);
	},
	close: (token) => {
		if (viewer?.token !== token) return;
		viewer.viewer.close();
		viewer = undefined;
	},
});

if (typeof window !== "undefined") {
	hasImmersiveVR().then((supported) => {
		webSessions.isSupported = supported;
	});
}
