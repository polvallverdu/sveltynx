/**
 * Moves what two pages have in common from its place on one to its place on the other. Call it once,
 * in the `<script>` of the outermost `+layout.svelte`. Then give an element of both pages the same
 * name, with the web's own style: `style="view-transition-name: cover-1"`.
 *
 * A phone needs only the names. This is for the website, whose browser asks for it to be started.
 */
export declare function pageTransitions(): void;

/**
 * Animates a change within a page. It is the browser's `document.startViewTransition`, for the phone
 * too:
 *
 * ```svelte
 * <button ontap={() => startViewTransition(() => (open = true))}>
 * ```
 *
 * An element with a `view-transition-name` that is there before and after moves to its new place, also
 * when another element has the name by then. One that comes or goes fades, or does what its
 * `view-transition-class` says: `expand`, `from-top`, `from-right`, `from-bottom` or `from-left`. With
 * `slide-left` or `slide-right` the new one pushes the old one out. Everything else on the page fades
 * into what it is now.
 */
export declare function startViewTransition(update: () => void): void;
