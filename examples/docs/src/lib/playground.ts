/**
 * Compiles an example the docs page's editor changed, in the browser, as the website build does:
 * `toWeb` first, then Svelte. Loaded only when someone edits, as Svelte's compiler is large.
 */
import { toWeb } from "@sveltynx/kit/to-web";
import type { Component } from "svelte";
import { compile } from "svelte/compiler";

type Load = () => Promise<Record<string, unknown>>;

/** The imports an example may have. Each is loaded only when an example asks for it. */
const known: Record<string, Load> = {
	svelte: () => import("svelte"),
	"svelte/internal/client": () => import("svelte/internal/client"),
	"svelte/internal/disclose-version": () => import("svelte/internal/disclose-version"),
	"svelte/internal/init-operations": () => import("svelte/internal/init-operations"),
	"svelte/internal/flags/legacy": () => import("svelte/internal/flags/legacy"),
	"svelte/internal/flags/async": () => import("svelte/internal/flags/async"),
	"svelte/easing": () => import("svelte/easing"),
	"svelte/events": () => import("svelte/events"),
	"svelte/motion": () => import("svelte/motion"),
	"svelte/reactivity": () => import("svelte/reactivity"),
	"svelte/store": () => import("svelte/store"),
	"svelte/transition": () => import("svelte/transition"),
	"sveltynx/device": () => import("sveltynx/device"),
	"$app/navigation": () => import("$app/navigation"),
	"$app/state": () => import("$app/state"),
	"#lib/icons.ts": () => import("#lib/icons.ts"),
	"#lib/assets/logo.png": () => import("#lib/assets/logo.png"),
	"@sveltynx/kit/components": () => import("@sveltynx/kit/components"),
	"@sveltynx/kit/ui": () => import("@sveltynx/kit/ui"),
	"@sveltynx/kit/swift-ui": () => import("@sveltynx/kit/swift-ui"),
	"@sveltynx/kit/swift-ui/modifiers": () => import("@sveltynx/kit/swift-ui/modifiers"),
	"@sveltynx/kit/jetpack-compose": () => import("@sveltynx/kit/jetpack-compose"),
	"@sveltynx/kit/jetpack-compose/modifiers": () =>
		import("@sveltynx/kit/jetpack-compose/modifiers"),
	"@sveltynx/kit/styles": () => import("@sveltynx/kit/styles"),
	"@sveltynx/kit/keyboard": () => import("@sveltynx/kit/keyboard"),
	"@sveltynx/kit/web-props": () => import("@sveltynx/kit/web-props"),
	"@sveltynx/kit/elements/image": () => import("@sveltynx/kit/elements/image"),
	"@sveltynx/kit/elements/list": () => import("@sveltynx/kit/elements/list"),
	"@sveltynx/kit/elements/list-item": () => import("@sveltynx/kit/elements/list-item"),
	"@sveltynx/kit/elements/overlay": () => import("@sveltynx/kit/elements/overlay"),
	"@sveltynx/kit/elements/refresh": () => import("@sveltynx/kit/elements/refresh"),
	"@sveltynx/kit/elements/scroll-view": () => import("@sveltynx/kit/elements/scroll-view"),
	"@sveltynx/kit/elements/svg": () => import("@sveltynx/kit/elements/svg"),
	"@sveltynx/kit/elements/text": () => import("@sveltynx/kit/elements/text"),
	"@sveltynx/kit/elements/view": () => import("@sveltynx/kit/elements/view"),
	"@sveltynx/kit/elements/viewpager": () => import("@sveltynx/kit/elements/viewpager"),
	"@sveltynx/dialogs": () => import("@sveltynx/dialogs"),
	"@sveltynx/haptics": () => import("@sveltynx/haptics"),
};
const components = import.meta.glob<Record<string, unknown>>("./components/ui/*.svelte");
for (const [file, load] of Object.entries(components)) {
	known[`#lib/components/ui/${file.slice("./components/ui/".length)}`] = load;
}

async function load(name: string): Promise<Record<string, unknown>> {
	const found = known[name];
	if (!found) {
		throw new Error(
			`"${name}" cannot be imported here. The docs' examples know Svelte, the components, @sveltynx/kit, @sveltynx/dialogs and @sveltynx/haptics.`,
		);
	}
	return found();
}

/** `a, b as c` to `a, b: c`. */
const destructure = (names: string) => names.replace(/\s+as\s+/g, ": ");

/** Turns the compiler's `import` lines into calls of `load`, so the code can run from a string. */
export function linkImports(code: string): string {
	return code
		.replace(
			/^import\s+(['"])([^'"]+)\1;?$/gm,
			(_, __, name) => `await __load(${JSON.stringify(name)});`,
		)
		.replace(
			/^import\s+([\s\S]+?)\s+from\s+(['"])([^'"]+)\2;?$/gm,
			(_, what: string, __, name: string) => {
				const module = `await __load(${JSON.stringify(name)})`;
				const all = what.match(/^\*\s+as\s+([\w$]+)$/);
				if (all) return `const ${all[1]} = ${module};`;
				const parts = what.match(/^([\w$]+)?\s*,?\s*(\{[\s\S]*\})?$/);
				if (!parts) throw new Error(`The example has an import that cannot be read: ${what}`);
				const [, fallback, named] = parts;
				const id = `__m${Math.random().toString(36).slice(2, 8)}`;
				return [
					`const ${id} = ${module};`,
					fallback ? `const ${fallback} = ${id}.default;` : "",
					named ? `const ${destructure(named)} = ${id};` : "",
				].join(" ");
			},
		)
		.replace(/^export default /m, "__exports.default = ");
}

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
	...args: string[]
) => (...values: unknown[]) => Promise<void>;

export async function compileExample(source: string): Promise<Component> {
	const filename = "Example.svelte";
	const web = toWeb(source, filename)?.code ?? source;
	const { js, warnings } = compile(web, { filename, generate: "client", css: "injected" });
	for (const warning of warnings) console.warn(warning.message);
	const exports: { default?: Component } = {};
	await new AsyncFunction("__load", "__exports", linkImports(js.code))(load, exports);
	if (!exports.default) throw new Error("The example has no component.");
	return exports.default;
}
