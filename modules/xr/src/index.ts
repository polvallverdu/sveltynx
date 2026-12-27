import Image from "./native/ImmersiveImage.svelte";
import Video from "./native/ImmersiveVideo.svelte";
import PanelView from "./native/Panel.svelte";
import type { ImmersiveImageComponent, ImmersiveVideoComponent, PanelComponent } from "./types.js";

export { xr } from "./native.js";
export type * from "./types.js";

/**
 * Shows a player of `@sveltynx/video` around the user while `open` is true. It plays on where it was,
 * and the page's controls still work. Without an immersive space it is a look-around view.
 */
export const ImmersiveVideo = Video as unknown as ImmersiveVideoComponent;

/** Shows a picture around the user while `open` is true. Large ones are read at the size the screen can show. */
export const ImmersiveImage = Image as unknown as ImmersiveImageComponent;

/**
 * Puts its children in space as a panel of their own, beside the app's, on Android XR. The app goes to
 * Full Space while one is shown. Elsewhere they stay on the page, where the panel is.
 */
export const Panel = PanelView as unknown as PanelComponent;
