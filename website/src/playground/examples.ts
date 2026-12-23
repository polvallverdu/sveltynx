/**
 * The code of every example, by its name. Only the playground loads it. Those of the docs are
 * `demos/<name>.svelte`. The playground's own are `playground/<name>.svelte`, or a folder with several
 * pages, which become one text with a line above each that says where the file is in an app.
 */
const demos = import.meta.glob<string>("../../../examples/docs/src/demos/*.svelte", {
	query: "?raw",
	import: "default",
	eager: true,
});
const own = import.meta.glob<string>("../../../examples/docs/src/playground/**/*.svelte", {
	query: "?raw",
	import: "default",
	eager: true,
});

export const examples = new Map<string, string>();
for (const [file, code] of Object.entries(demos)) {
	examples.set(file.split("/").pop()!.slice(0, -".svelte".length), `${code.trimEnd()}\n`);
}
for (const [file, code] of Object.entries(own).sort(([a], [b]) => a.length - b.length)) {
	const [name = "", ...route] = file.split("/src/playground/")[1]!.split("/");
	if (!route.length) {
		examples.set(name.slice(0, -".svelte".length), `${code.trimEnd()}\n`);
		continue;
	}
	const before = examples.get(name);
	const text = `<!-- src/routes/${route.join("/")} -->\n${code.trimEnd()}\n`;
	examples.set(name, before ? `${before}\n${text}` : text);
}
