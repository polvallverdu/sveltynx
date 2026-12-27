import Image from "./native/ImmersiveImage.svelte";
import Video from "./native/ImmersiveVideo.svelte";
import type { ImmersiveImageComponent, ImmersiveVideoComponent } from "./types.js";

export { xr } from "./native.js";
export type * from "./types.js";

/**
 * Shows a player of `@sveltynx/video` around the user while `open` is true. It plays on where it was,
 * and the page's controls still work. Without an immersive space it is a look-around view.
 */
export const ImmersiveVideo = Video as unknown as ImmersiveVideoComponent;

/** Shows a picture around the user while `open` is true. Large ones are read at the size the screen can show. */
export const ImmersiveImage = Image as unknown as ImmersiveImageComponent;
