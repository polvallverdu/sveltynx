/**
 * Several pages in one text, for the playground: a line such as
 * `<!-- src/routes/books/[id]/+page.svelte -->` starts each file.
 */
import type { Component } from "svelte";
import { compileExample, type Example, type ExampleError } from "#lib/playground.ts";

const FILE = /^<!--\s*src\/routes\/((?:.+\/)?)\+(page|layout)\.svelte\s*-->[ \t]*$/gm;

/** What `page` of `$app/state` is on a screen. */
export interface PageState {
	url: URL;
	params: Record<string, string>;
	route: { id: string };
	data: object;
	form: null;
	status: number;
	error: null;
	state: object;
}

export interface Screen {
	id: number;
	url: string;
	component: Component;
}

export interface App {
	/** Draws a screen for the address, or nothing if no page has it. */
	screen(url: string): Promise<Screen | undefined>;
	layout?: Component;
	explain(error: unknown): ExampleError;
}

interface File {
	route: string;
	kind: "page" | "layout";
	/** The file, on the lines it has in the whole text, so an error's line is the right one. */
	source: string;
}

/** The files in `code`, or undefined when it is a single one. */
export function filesOf(code: string): File[] | undefined {
	const starts = [...code.matchAll(FILE)];
	if (!starts.length) return undefined;
	return starts.map((start, index) => ({
		route: `/${start[1]!.replace(/\([^/]+\)\/|\/$/g, "").replace(/\/$/, "")}`,
		kind: start[2] as File["kind"],
		source:
			code.slice(0, start.index).replace(/[^\n]/g, "") +
			code.slice(start.index, starts[index + 1]?.index),
	}));
}

/** The params of `pathname` if the route `/books/[id]` has it. */
export function match(route: string, pathname: string): Record<string, string> | undefined {
	const names: string[] = [];
	const pattern = route
		.split("/")
		.map((part) => {
			const param = /^\[(\w+)\]$/.exec(part);
			if (!param) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			names.push(param[1]!);
			return "([^/]+)";
		})
		.join("/");
	const found = new RegExp(`^${pattern}/?$`).exec(pathname);
	if (!found) return undefined;
	return Object.fromEntries(
		names.map((name, index) => [name, decodeURIComponent(found[index + 1]!)]),
	);
}

let lastId = 0;

export async function compileApp(files: File[]): Promise<App> {
	const pages = files.filter(({ kind }) => kind === "page");
	// A route of words comes before one with a param, as in SvelteKit.
	pages.sort((a, b) => Number(a.route.includes("[")) - Number(b.route.includes("[")));
	const examples: (Example | undefined)[] = [];

	const pageAt = (url: URL, route: string, params: Record<string, string>): PageState => ({
		url,
		params,
		route: { id: route },
		data: {},
		form: null,
		status: 200,
		error: null,
		state: {},
	});
	const make = async (file: File, page: PageState) => {
		const index = files.indexOf(file);
		const example = await compileExample(file.source, { page, id: index });
		examples[index] = example;
		return example.component;
	};

	// All of them now, so a mistake in a page shows before it is open.
	const start = new URL("http://app/");
	for (const file of files) await make(file, pageAt(start, file.route, {}));
	const outer = files.find(({ kind, route }) => kind === "layout" && route === "/");

	return {
		layout: outer && (await make(outer, pageAt(start, "/", {}))),
		async screen(address) {
			const url = new URL(address, start);
			if (url.origin !== start.origin) return undefined;
			for (const file of pages) {
				const params = match(file.route, url.pathname);
				if (!params) continue;
				const component = await make(file, pageAt(url, file.route, params));
				return { id: ++lastId, url: url.pathname + url.search, component };
			}
			return undefined;
		},
		explain(error) {
			const stack = error instanceof Error ? (error.stack ?? "") : "";
			const index = Number(/playground-code-(\d+)\.js/.exec(stack)?.[1] ?? 0);
			return (examples[index] ?? examples.find(Boolean))!.explain(error);
		},
	};
}
