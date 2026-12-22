/** The code of every example of the docs, by its name. Only the playground loads it. */
const files = import.meta.glob<string>("../../../examples/docs/src/demos/*.svelte", {
	query: "?raw",
	import: "default",
	eager: true,
});

export const examples = new Map(
	Object.entries(files).map(([file, code]) => [
		file.split("/").pop()!.slice(0, -".svelte".length),
		`${code.trimEnd()}\n`,
	]),
);
