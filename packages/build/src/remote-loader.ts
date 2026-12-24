import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { type Expression, type Pattern, parse } from "acorn";
import { askSvelteKit, type Kind } from "./remote.js";

interface LoaderContext {
	readonly resourcePath: string;
	readonly hot?: boolean;
	getOptions(): { root: string; kit: string; live: string; isEnabled: boolean };
	async(): (error: Error | null, code?: string) => void;
}

const KINDS: Record<string, Kind> = {
	query: "query",
	"query.batch": "query_batch",
	"query.live": "query_live",
	command: "command",
	form: "form",
	prerender: "prerender",
};
/** SvelteKit's client for each kind, in `runtime/client/remote-functions`. `query.live` has ours. */
const FILES: Partial<Record<Kind, string>> = {
	query: "query/index.js",
	query_batch: "query-batch.svelte.js",
	command: "command.svelte.js",
	form: "form.svelte.js",
	prerender: "prerender.svelte.js",
};

/**
 * What a remote file exports, from its code: `export const getPosts = query(...)`. Undefined if a
 * function is made in another way, which only running the file tells.
 */
export function readKinds(code: string): Map<string, Kind> | undefined {
	const { body } = parse(code, { ecmaVersion: "latest", sourceType: "module" });
	/** The names that `$app/server` has in this file. */
	const names = new Map<string, string>();
	const values = new Map<string, Kind | undefined>();
	const kindOf = (value: Expression | null | undefined): Kind | undefined => {
		if (value?.type !== "CallExpression") return undefined;
		let { callee } = value;
		const parts: string[] = [];
		while (callee.type === "MemberExpression" && callee.property.type === "Identifier") {
			parts.unshift(callee.property.name);
			callee = callee.object as Expression;
		}
		const first = callee.type === "Identifier" ? names.get(callee.name) : undefined;
		if (first === undefined) return undefined;
		return KINDS[[...(first === "*" ? [] : [first]), ...parts].join(".")];
	};
	const declare = (id: Pattern, init: Expression | null | undefined) => {
		if (id.type === "Identifier") values.set(id.name, kindOf(init));
	};

	for (const statement of body) {
		if (statement.type !== "ImportDeclaration" || statement.source.value !== "$app/server")
			continue;
		for (const specifier of statement.specifiers) {
			if (specifier.type !== "ImportSpecifier") names.set(specifier.local.name, "*");
			else if (specifier.imported.type === "Identifier") {
				names.set(specifier.local.name, specifier.imported.name);
			}
		}
	}
	const exported: [name: string, local: string][] = [];
	for (const statement of body) {
		if (statement.type === "ExportAllDeclaration") return undefined;
		if (statement.type === "ExportDefaultDeclaration") return undefined;
		if (statement.type === "VariableDeclaration") {
			for (const { id, init } of statement.declarations) declare(id, init);
		}
		if (statement.type !== "ExportNamedDeclaration") continue;
		if (statement.source) return undefined;
		if (statement.declaration?.type === "VariableDeclaration") {
			for (const { id, init } of statement.declaration.declarations) {
				if (id.type !== "Identifier") return undefined;
				declare(id, init);
				exported.push([id.name, id.name]);
			}
		} else if (statement.declaration) return undefined;
		for (const { exported: name, local } of statement.specifiers) {
			if (name.type !== "Identifier" || local.type !== "Identifier") return undefined;
			exported.push([name.name, local.name]);
		}
	}
	const kinds = new Map<string, Kind>();
	for (const [name, local] of exported) {
		const kind = values.get(local);
		if (!kind) return undefined;
		kinds.set(name, kind);
	}
	return kinds;
}

interface Files {
	/** SvelteKit's `src/runtime`. */
	kit: string;
	/** What the phone has for `query.live`. */
	live: string;
}

/** The code that takes the file's place on the phone. */
export function writeClient(kinds: Map<string, Kind>, hash: string, files: Files): string {
	const lines = [...new Set(kinds.values())].map((kind) => {
		const file = FILES[kind];
		const from = file ? path.join(files.kit, "client/remote-functions", file) : files.live;
		return `import { ${kind} } from ${JSON.stringify(from)};`;
	});
	const names = [...kinds.keys()];
	names.forEach((name, index) => {
		const id = JSON.stringify(`${hash}/${name}`);
		lines.push(`const remote${index} = /* @__PURE__ */ ${kinds.get(name)}(${id});`);
	});
	lines.push(`export { ${names.map((name, index) => `remote${index} as ${name}`).join(", ")} };`);
	return `${lines.join("\n")}\n`;
}

/** Puts functions that call the server in the place of a `*.remote.ts`. */
export default function remoteLoader(this: LoaderContext, source: string): void {
	const done = this.async();
	const { root, kit, live, isEnabled } = this.getOptions();
	const file = path.relative(root, this.resourcePath).split(path.sep).join("/");
	const write = async () => {
		if (!isEnabled) {
			throw new Error(
				`${file} has remote functions, which are off. Set experimental: { remoteFunctions: true } in sveltekit(), in your Vite config`,
			);
		}
		// SvelteKit's own, so that the server knows the names.
		const { hash } = (await import(
			pathToFileURL(path.join(path.dirname(kit), "utils/hash.js")).href
		)) as { hash(text: string): string };
		const kinds = readKinds(source) ?? (await askSvelteKit(root, this.resourcePath));
		const code = writeClient(kinds, hash(file), { kit, live });
		if (!this.hot) return code;
		// SvelteKit's `query` asks again for what is on the screen when it runs again, so the module is
		// to change with the file.
		const version = createHash("sha1").update(source).digest("hex");
		return `${code}import.meta.webpackHot?.accept(); // ${version}\n`;
	};
	write().then(
		(code) => done(null, code),
		(error: Error) => done(error),
	);
}
