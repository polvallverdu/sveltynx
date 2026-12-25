// The order of the nodes follows SvelteKit's create_manifest_data (MIT, see NOTICE), because the
// server names nodes by their place in a page's list of layouts.
import fs from "node:fs";
import path from "node:path";

interface Files {
	component?: string;
	universal?: string;
	server?: string;
	/** `+page@group` starts from that folder's layout. */
	parent?: string;
}
interface Folder {
	id: string;
	segment: string;
	parent: Folder | null;
	layout?: Files;
	error?: string;
	page?: Files;
}
export interface ScannedRoute {
	id: string;
	layouts: (number | undefined)[];
	errors: (number | undefined)[];
	leaf: number;
}
export interface Scanned {
	/** Layouts and pages. Without a component, a layout only holds data. */
	nodes: Files[];
	errors: string[];
	routes: ScannedRoute[];
	folders: string[];
}

const FILE = /^\+(page|layout|error)(?:@([^.]*))?(\.server)?\.(svelte|js|ts)$/;

export function scanRoutes(root: string): Scanned {
	const all: Folder[] = [];
	const walk = (id: string, segment: string, parent: Folder | null) => {
		const folder: Folder = { id, segment, parent };
		all.push(folder);
		const directory = path.join(root, id);
		const names = fs.readdirSync(directory).sort((a, b) => (a < b ? -1 : 1));
		const isFolder = (name: string) => fs.statSync(path.join(directory, name)).isDirectory();
		for (const name of names) {
			const [, kind, reset, server, extension] = FILE.exec(name) ?? [];
			if (!kind || isFolder(name)) continue;
			const file = path.join(directory, name);
			if (kind === "error") {
				folder.error = file;
				continue;
			}
			const key = kind as "page" | "layout";
			const files = folder[key] ?? {};
			folder[key] = files;
			if (extension !== "svelte") files[server ? "server" : "universal"] = file;
			else {
				files.component = file;
				if (reset !== undefined) files.parent = reset;
			}
		}
		for (const name of names) if (isFolder(name)) walk(path.posix.join(id, name), name, folder);
	};
	walk("/", "", null);

	// There is always an outermost layout, if only an empty one.
	const first = all[0] as Folder;
	first.layout ??= {};

	// A page without a component is one that only sends the visitor to another.
	const withPage = all.filter(({ page }) => page);
	const nodes = [
		...all.flatMap(({ layout }) => layout ?? []),
		...withPage.map(({ page }) => page as Files),
	];
	const errors = all.flatMap(({ error }) => error ?? []);
	const routes = withPage.map((folder) => {
		const page = folder.page as Files;
		const route: ScannedRoute = {
			id: folder.id,
			layouts: [],
			errors: [],
			leaf: nodes.indexOf(page),
		};
		let wanted = page.parent;
		for (let at: Folder | null = folder; at; at = at.parent) {
			if (wanted !== undefined && at.segment !== wanted) continue;
			if (at.layout || at.error) {
				route.layouts.unshift(at.layout && nodes.indexOf(at.layout));
				route.errors.unshift(at.error === undefined ? undefined : errors.indexOf(at.error));
			}
			wanted = at.layout?.parent;
		}
		if (wanted !== undefined) {
			throw new Error(`${folder.id} asks for the layout of "${wanted}", which is not around it`);
		}
		return route;
	});
	return { nodes, errors, routes, folders: all.map(({ id }) => path.join(root, id)) };
}

const find = (base: string) =>
	[`${base}.ts`, `${base}.js`, `${base}/index.ts`, `${base}/index.js`].find((file) =>
		fs.existsSync(file),
	);

/** The app's entry file: everything in `src/routes`, for the router in `@sveltynx/kit/native`. */
/**
 * Whether a page has something to ask the server for before it opens. One with only form actions
 * has not, so it opens without a connection too.
 */
export function hasServerLoad(file: string | undefined): boolean {
	return file !== undefined && /\bload\b|export\s*\*/.test(fs.readFileSync(file, "utf8"));
}

export function writeEntry(source: string, server: string): { code: string; folders: string[] } {
	const { nodes, errors, routes, folders } = scanRoutes(path.join(source, "routes"));
	const lines: string[] = [];
	const add = (file: string | undefined, name: string, kind: "default" | "all") => {
		if (!file) return undefined;
		lines.push(`import ${kind === "all" ? "* as " : ""}${name} from ${JSON.stringify(file)};`);
		return name;
	};
	const list = nodes.map(
		({ component, universal, server }, index) =>
			`{ component: ${add(component, `component${index}`, "default")}, universal: ${add(universal, `module${index}`, "all")}, server: ${hasServerLoad(server)} }`,
	);
	const errorNames = errors.map((file, index) => add(file, `error${index}`, "default"));
	const params = add(find(path.join(source, "params")), "params", "all");
	const hooks = add(find(path.join(source, "hooks")), "hooks", "all");
	const client = add(find(path.join(source, "hooks.client")), "client", "all");
	const array = (values: (number | undefined)[]) =>
		`[${values.map((value) => value ?? "undefined").join(", ")}]`;
	return {
		folders,
		// The look of the package's controls comes first, so that the classes of the app win.
		code: `import "@sveltynx/kit/native/controls.css";
${lines.join("\n")}
import { start } from "@sveltynx/kit/native";

start({
	nodes: [
		${list.join(",\n\t\t")}
	],
	errors: [${errorNames.join(", ")}],
	routes: [
		${routes
			.map(
				({ id, layouts, errors, leaf }) =>
					`{ id: ${JSON.stringify(id)}, layouts: ${array(layouts)}, errors: ${array(errors)}, leaf: ${leaf} }`,
			)
			.join(",\n\t\t")}
	],
	params: ${params ? `${params}.params ?? ${params}` : "{}"},
	hooks: { ${[hooks, client]
		.filter(Boolean)
		.map((name) => `...${name}`)
		.join(", ")} },
	server: ${JSON.stringify(server)},
});
`,
	};
}
