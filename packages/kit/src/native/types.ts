import type { Component } from "svelte";

/** A `+page` or `+layout`: its component, its `load` for both sides, and whether it has server data. */
export interface RouteNode {
	component: Component<Record<string, unknown>>;
	universal?: { load?: (event: never) => unknown; [option: string]: unknown };
	server: boolean;
}

/** One page, and the layouts and error pages around it from the outside in. Numbers are nodes. */
export interface RouteEntry {
	id: string;
	layouts: (number | undefined)[];
	errors: (number | undefined)[];
	leaf: number;
}

export interface Manifest {
	nodes: RouteNode[];
	routes: RouteEntry[];
	errors: Component<Record<string, unknown>>[];
	params: Record<string, unknown>;
	hooks: {
		reroute?: (event: { url: URL; fetch: unknown }) => unknown;
		// biome-ignore lint/suspicious/noExplicitAny: each one knows the value it made.
		transport?: Record<string, { encode(value: any): unknown; decode(value: any): any }>;
		handleError?: (input: {
			error: unknown;
			event: unknown;
			status: number;
			message: string;
		}) => unknown;
		init?: () => unknown;
	};
	/** The website's address in the released app. */
	server: string;
}

export interface AppError {
	message: string;
	status?: number;
	[key: string]: unknown;
}

/** What a `load` read, so it runs again only when that changes. */
export interface Uses {
	dependencies: Set<string>;
	params: Set<string>;
	search_params: Set<string>;
	parent: boolean;
	route: boolean;
	url: boolean;
}

export interface DataNode {
	data: Record<string, unknown> | null;
	uses: Uses;
}

/** A node with its data loaded. */
export interface Loaded {
	node: number;
	server: DataNode | null;
	universal: DataNode | null;
	data: Record<string, unknown>;
}
