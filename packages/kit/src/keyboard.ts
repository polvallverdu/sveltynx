/**
 * Enter and space press what `ontap` made a button, as they do a `<button>`. The server never runs
 * this: the preprocessor's import resolves to the empty server module there.
 */
document.addEventListener("keydown", (event) => {
	const target = event.target as HTMLElement | null;
	if (event.key !== "Enter" && event.key !== " ") return;
	if (!target?.matches("[data-sveltynx-tap]") || event.repeat) return;
	event.preventDefault();
	target.click();
});
