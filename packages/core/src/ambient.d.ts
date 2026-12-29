/**
 * What the editor knows about Lynx's elements in `.svelte` files. `src/app.d.ts` brings it in:
 * `/// <reference types="sveltynx/ambient" />`
 */
import type { HTMLAttributes } from "svelte/elements";

type TapHandler<T extends EventTarget> = (
	event: Event & { currentTarget: EventTarget & T },
) => unknown;

interface ScrollEvent {
	detail: { scrollTop: number; scrollLeft: number; scrollHeight: number; scrollWidth: number };
}

declare global {
	interface FormData {
		/** The phone only: a file by its address. `fetch` reads it from the disk while it sends it. */
		append(
			name: string,
			file: Blob | { uri: string; name?: string | null; type?: string | null },
			fileName?: string,
		): void;
		set(
			name: string,
			file: Blob | { uri: string; name?: string | null; type?: string | null },
			fileName?: string,
		): void;
	}
}

declare module "svelte/elements" {
	interface DOMAttributes<T extends EventTarget> {
		/** A tap on the phone, and a click on the website. */
		ontap?: TapHandler<T> | null | undefined;
		/** Like `ontap`, but the elements around this one do not hear it. */
		oncatchtap?: TapHandler<T> | null | undefined;
		"oncapture-bindtap"?: TapHandler<T> | null | undefined;
		"oncapture-catchtap"?: TapHandler<T> | null | undefined;
		/** A finger that stays for half a second, or a mouse on the website. No tap follows. */
		onlongpress?: TapHandler<T> | null | undefined;
		/** The keyboard's enter key in a field. */
		onconfirm?: TapHandler<T> | null | undefined;
	}

	// `<view>`, `<text>` and `<image>` are SVG's names too, so Svelte knows them as such.
	interface SVGAttributes<T extends EventTarget> {
		/** An imported picture, an address, or a path such as `/logo.png` for a file in `static`. */
		src?: string | null | undefined;
		/** How an `<image>` fits its box. Without it the picture is stretched. */
		mode?: "scaleToFill" | "aspectFit" | "aspectFill" | "center" | null | undefined;
		/** What an `<image>` shows, for a screen reader. `""` for one that is only decoration. */
		alt?: string | null | undefined;
		/** The most lines a `<text>` has. What is longer ends in three dots. */
		"text-maxline"?: string | number | null | undefined;
		/** `false` lets touches through to what is under the element, on the phone. */
		"user-interaction-enabled"?: boolean | null | undefined;
		/** Lets the user select a `<text>`. */
		"text-selection"?: boolean | null | undefined;
	}

	interface SvelteHTMLElements {
		"scroll-view": Omit<HTMLAttributes<HTMLElement>, "onscroll"> & {
			"scroll-orientation"?: "vertical" | "horizontal" | "both" | null | undefined;
			"enable-scroll"?: boolean | null | undefined;
			"scroll-bar-enable"?: boolean | null | undefined;
			bounces?: boolean | null | undefined;
			"upper-threshold"?: number | null | undefined;
			"lower-threshold"?: number | null | undefined;
			onscroll?: ((event: ScrollEvent) => unknown) | null | undefined;
			onscrolltoupper?: ((event: ScrollEvent) => unknown) | null | undefined;
			onscrolltolower?: ((event: ScrollEvent) => unknown) | null | undefined;
		};
	}
}
