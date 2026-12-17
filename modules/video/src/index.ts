import { nativeModule } from "sveltynx/module";
import View from "./native/VideoView.svelte";
import { NativeVideoPlayer, owned } from "./player.js";
import type { VideoPlayer, VideoSource, VideoViewComponent } from "./types.js";

export type * from "./types.js";

/** A player that lives until `release()`, or until the page is gone. */
export function createVideoPlayer(source: VideoSource): VideoPlayer {
	return new NativeVideoPlayer(source);
}

/**
 * A player that ends with the component that makes it. `setup` runs once, to play it or set it up:
 *
 * ```ts
 * const player = useVideoPlayer("https://example.com/film.m3u8", (player) => player.play());
 * ```
 */
export function useVideoPlayer(
	source: VideoSource,
	setup?: (player: VideoPlayer) => void,
): VideoPlayer {
	const player = owned(new NativeVideoPlayer(source));
	setup?.(player);
	return player;
}

/** Shows a player. Give it a size, for example with `aspect-video w-full`. */
export const VideoView = View as unknown as VideoViewComponent;

/** Whether the phone has picture in picture. Android 8 and later, when the maker left it in. */
export function isPictureInPictureSupported(): boolean {
	return nativeModule("Video").call<boolean>("isPictureInPictureSupported");
}
