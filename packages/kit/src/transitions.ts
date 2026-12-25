/**
 * Moves what two pages have in common from its place on one to its place on the other. Call it once,
 * in the `<script>` of the outermost `+layout.svelte`. Then give an element of both pages the same
 * name, with the web's own style: `style="view-transition-name: cover-1"`.
 *
 * A phone needs only the names. This is for the website, whose browser asks for it to be started.
 */
export declare function pageTransitions(): void;
