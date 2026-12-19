import { device } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";
import { DesktopVideoPlayer } from "./desktop.js";
import View from "./native/VideoView.svelte";
import { NativeVideoPlayer, owned } from "./player.js";
import { makePool } from "./pool.js";
import type { VideoPlayer, VideoPool, VideoSource, VideoViewComponent } from "./types.js";

export type * from "./types.js";

/** A player that lives until `release()`, or until the page is gone. */
export function createVideoPlayer(source: VideoSource): VideoPlayer {
	return device.platform === "desktop"
		? new DesktopVideoPlayer(source)
		: new NativeVideoPlayer(source);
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
	const player = owned(createVideoPlayer(source));
	setup?.(player);
	return player;
}

/** Shows a player. Give it a size, for example with `aspect-video w-full`. */
export const VideoView = View as unknown as VideoViewComponent;

/** Whether the phone has picture in picture. Android 8 and later, when the maker left it in. */
export function isPictureInPictureSupported(): boolean {
	return nativeModule("Video").call<boolean>("isPictureInPictureSupported");
}

/**
 * A few players for the films of a list, as a phone can decode only a few at once. Each row claims
 * one while it is in sight, and shows a picture of its own while it has none:
 *
 * ```ts
 * const pool = createVideoPool(3);
 * // In the row's component:
 * const claim = pool.claim(film);
 * onDestroy(() => claim.release());
 * ```
 */
export function createVideoPool(size = 3): VideoPool {
	return makePool(size, createVideoPlayer);
}

const cache = nativeModule("Video");

/** Removes what `useCaching` kept. Only while no player plays a cached film. */
export const clearVideoCacheAsync = (): Promise<void> => cache.callAsync("clearCache");

/** The most the cache keeps, in bytes: 1 GB at first. Only while no player uses it. */
export const setVideoCacheSizeAsync = (bytes: number): Promise<void> =>
	cache.callAsync("setCacheSize", bytes);

/** What the cache holds now, in bytes. */
export const getCurrentVideoCacheSize = (): number => cache.call<number>("cacheSize");
