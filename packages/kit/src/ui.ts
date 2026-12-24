/*
 * Everything here is in one name, `ui`, as most of it has the name of a component that a page uses:
 * `Text`, `Button` and `Switch` are those of `@sveltynx/kit/components`, for an editor too.
 */
export * as ui from "./ui-set.js";
/** A `Header`, `Segments` or `Select` that `sveltynx add` once copied into an app imports these. */
export { type BarItem, NavigationBar, Picker } from "./ui-set.js";
