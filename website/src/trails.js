/**
 * The address of the example app Trails, once it has a public repository: such as
 * "https://github.com/someone/trails". Set it here only. Then the page about it links to the repository
 * and to each file on its branch `main`. While it is empty, the page names the files without links.
 */
export const TRAILS = /** @type {string} */ ("https://github.com/polvallverdu/trails");

/** The address of a file of the app. */
export const fileOf = (/** @type {string} */ file) =>
	TRAILS && `${TRAILS}/blob/main/${file.split("/").map(encodeURIComponent).join("/")}`;
