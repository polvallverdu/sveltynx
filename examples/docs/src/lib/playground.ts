/**
 * Compiles code of a docs page's editor or of the playground, in the browser, as the website build
 * does: `toWeb` first, then Svelte. Loaded only when someone edits, as Svelte's compiler is large.
 */
import { originalPositionFor, type SourceMapInput, TraceMap } from "@jridgewell/trace-mapping";
import { toWeb } from "@sveltynx/kit/to-web";
import type { Component } from "svelte";
import { compile } from "svelte/compiler";
import { open } from "#lib/opened.svelte.ts";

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
	// A layout imports the app's styles, which are here already.
	"../app.css": async () => ({}),
	// An example is one page, so there is no other to go to.
	"$app/navigation": async () => ({ ...(await import("$app/navigation")), goto: open }),
	"$app/state": () => import("$app/state"),
	"#lib/icons.ts": () => import("#lib/icons.ts"),
	"#lib/assets/logo.png": () => import("#lib/assets/logo.png"),
	"@sveltynx/kit/components": () => import("@sveltynx/kit/components"),
	"@sveltynx/kit/transitions": () => import("@sveltynx/kit/transitions"),
	"@sveltynx/kit/ui": () => import("@sveltynx/kit/ui"),
	"@sveltynx/kit/swift-ui": () => import("@sveltynx/kit/swift-ui"),
	"@sveltynx/kit/swift-ui/modifiers": () => import("@sveltynx/kit/swift-ui/modifiers"),
	"@sveltynx/kit/jetpack-compose": () => import("@sveltynx/kit/jetpack-compose"),
	"@sveltynx/kit/jetpack-compose/modifiers": () =>
		import("@sveltynx/kit/jetpack-compose/modifiers"),
	"@sveltynx/kit/styles": () => import("@sveltynx/kit/styles"),
	"@sveltynx/kit/keyboard": () => import("@sveltynx/kit/keyboard"),
	"@sveltynx/kit/long-press": () => import("@sveltynx/kit/long-press"),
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
	"@sveltynx/audio-api": () => import("@sveltynx/audio-api"),
	"@sveltynx/battery": () => import("@sveltynx/battery"),
	"@sveltynx/crypto": () => import("@sveltynx/crypto"),
	"@sveltynx/device": () => import("@sveltynx/device"),
	"@sveltynx/dialogs": () => import("@sveltynx/dialogs"),
	"@sveltynx/haptics": () => import("@sveltynx/haptics"),
	"@sveltynx/localization": () => import("@sveltynx/localization"),
	"@sveltynx/network": () => import("@sveltynx/network"),
	"@sveltynx/speech": () => import("@sveltynx/speech"),
};
const components = import.meta.glob<Record<string, unknown>>("./components/ui/*.svelte");
for (const [file, load] of Object.entries(components)) {
	known[`#lib/components/ui/${file.slice("./components/ui/".length)}`] = load;
}

/**
 * The modules whose functions do nothing in a browser, or say that it cannot. A website can import
 * them, but there is nothing to see here.
 */
export const phoneOnly = new Set(
	[
		"alternate-app-icons",
		"apple-authentication",
		"application",
		"background-task",
		"brightness",
		"calendar",
		"contacts",
		"dev-client",
		"file-system",
		"google-sign-in",
		"local-authentication",
		"quick-actions",
		"secure-store",
		"store-review",
		"task-manager",
		"updates",
		"widgets",
	].map((name) => `@sveltynx/${name}`),
);

/** Why code cannot import `name` here, and what to do. */
export function whyMissing(name: string): string {
	const [scope, short] = name.split("/");
	const module = scope === "@sveltynx" && short !== "kit" ? `${scope}/${short}` : undefined;
	if (module && phoneOnly.has(module)) {
		return `${module} has no website version: it needs a phone. Try it in an app, with "bun add ${module}" and "bun run android".`;
	}
	if (module) {
		return `${module} is not in the playground. Try it in an app: "bun add ${module}".`;
	}
	if (/^(react-native|expo)\b/.test(name)) {
		return `"${name}" is for React Native. Sveltynx has its own modules, with Expo's names: see the docs of native modules.`;
	}
	if (name.startsWith("$lib/")) return `Write #lib/ and the file's extension in place of $lib/.`;
	return `"${name}" cannot be imported here. There are Svelte, sveltynx/device, @sveltynx/kit, the components in #lib/components/ui, and ${Object.keys(
		known,
	)
		.filter((one) => /^@sveltynx\/(?!kit)/.test(one))
		.join(", ")}.`;
}

/** What is wrong with the code, and where. */
export class ExampleError extends Error {
	constructor(
		message: string,
		/** The line and the column in the code as it was typed, from 1. */
		readonly line?: number,
		readonly column?: number,
	) {
		super(message);
	}
}

/** A module, which must have `names`. The build says so too, and without it they are `undefined`. */
async function load(name: string, names: string[] = []): Promise<Record<string, unknown>> {
	const found = known[name];
	if (!found) throw new Error(whyMissing(name));
	const module = await found();
	const missing = names.find((one) => !(one in module));
	if (missing) throw new Error(`"${name}" has no "${missing}".`);
	return module;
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
				const all = what.match(/^\*\s+as\s+([\w$]+)$/);
				if (all) return `const ${all[1]} = await __load(${JSON.stringify(name)});`;
				const parts = what.match(/^([\w$]+)?\s*,?\s*(\{[\s\S]*\})?$/);
				if (!parts) throw new Error(`The example has an import that cannot be read: ${what}`);
				const [, fallback, named] = parts;
				const wanted = [...(named ?? "").matchAll(/([\w$]+)(?:\s+as\s+[\w$]+)?\s*[,}]/g)];
				const names = [...(fallback ? ["default"] : []), ...wanted.map(([, name]) => name)];
				const module = `await __load(${JSON.stringify(name)}, ${JSON.stringify(names)})`;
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

/** A place in the typed code, in a line of a stack: every browser ends it with the line and column. */
const PLACE = /playground-code-\d+\.js:(\d+):(\d+)/;

/** `id` tells the files of a text with several pages apart in a stack. */
const evaluate = (code: string, id = 0) =>
	new AsyncFunction("__load", "__exports", `${code}\n//# sourceURL=playground-code-${id}.js`);

/** The lines a browser puts before the code of such a function. */
async function linesBefore(): Promise<number> {
	const { stack } = await evaluate("throw new Error();")({}, {}).then(
		() => new Error(),
		(error: Error) => error,
	);
	return Number(PLACE.exec(stack ?? "")?.[1] ?? 1) - 1;
}

export interface Example {
	component: Component;
	/** An error of the running code, with the place in the code that was typed. */
	explain(error: unknown): ExampleError;
}

export interface Options {
	/** What `page` of `$app/state` is for this code. SvelteKit's, unless it says otherwise. */
	page?: object;
	id?: number;
}

export async function compileExample(source: string, { page, id }: Options = {}): Promise<Example> {
	const filename = "Example.svelte";
	type Failure = Error & { start?: { line: number; column: number } };
	/** Svelte puts the address of its docs under the message. */
	const failed = (caught: unknown, map?: TraceMap) => {
		const { message, start } = caught as Failure;
		const place = start && map ? originalPositionFor(map, start) : start;
		const column = place?.column ?? undefined;
		return new ExampleError(
			message.replace(/\nhttps:\S+$/, ""),
			place?.line ?? undefined,
			column === undefined ? undefined : column + 1,
		);
	};

	let web: ReturnType<typeof toWeb>;
	try {
		web = toWeb(source, filename);
	} catch (caught) {
		throw failed(caught);
	}
	let js: ReturnType<typeof compile>["js"];
	try {
		const result = compile(web?.code ?? source, {
			filename,
			generate: "client",
			css: "injected",
			sourcemap: web?.map,
		});
		js = result.js;
		for (const warning of result.warnings) console.warn(warning.message);
	} catch (caught) {
		throw failed(caught, web ? new TraceMap(web.map as SourceMapInput) : undefined);
	}

	const map = new TraceMap(js.map as unknown as SourceMapInput);
	const before = await linesBefore();
	const explain = (caught: unknown) => {
		if (caught instanceof ExampleError) return caught;
		const { message: said, stack } = caught instanceof Error ? caught : new Error(String(caught));
		// A built Svelte says only the address of its docs about the error.
		const known = /^https:\/\/svelte\.dev\/e\/(\w+)$/.exec(said);
		const message = known ? `Svelte: ${known[1]!.replaceAll("_", " ")}. See ${said}` : said;
		const [, line, column] = PLACE.exec(stack ?? "") ?? [];
		const place = line
			? originalPositionFor(map, { line: Number(line) - before, column: Number(column) - 1 })
			: undefined;
		return place?.line
			? new ExampleError(message, place.line, (place.column ?? 0) + 1)
			: new ExampleError(message);
	};

	const loadFor = (name: string, names?: string[]) =>
		(page && name === "$app/state" ? Promise.resolve({ page }) : load(name, names)).catch(
			(caught: Error) => {
				const line = source
					.split("\n")
					.findIndex((text) => /["']/.test(text) && text.includes(name));
				throw new ExampleError(caught.message, line < 0 ? undefined : line + 1);
			},
		);
	const exports: { default?: Component } = {};
	try {
		await evaluate(linkImports(js.code), id)(loadFor, exports);
	} catch (caught) {
		throw explain(caught);
	}
	if (!exports.default) throw new ExampleError("The example has no component.");
	return { component: exports.default, explain };
}
