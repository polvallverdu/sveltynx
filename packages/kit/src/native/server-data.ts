/**
 * The one file that knows how SvelteKit's server sends data. That format is private, so an update
 * of SvelteKit can change it. `tests/src/gallery.test.js` checks it against the real server.
 */
import { parse, unflatten } from "devalue";
import type { AppError, DataNode, Uses } from "./types.js";

export type ServerAnswer =
	| { type: "redirect"; location: string }
	| { type: "data"; nodes: (ServerNode | null | undefined)[]; offline: boolean };
export type ServerNode =
	({ type: "data" } & DataNode) | { type: "skip" } | { type: "error"; error: AppError };

export type ActionResult =
	| { type: "success"; status: number; data?: Record<string, unknown>; location?: string }
	| { type: "failure"; status: number; data?: Record<string, unknown>; location?: string }
	| { type: "redirect"; status: number; location: string }
	| { type: "error"; status?: number; error: AppError; location?: string };

// biome-ignore lint/suspicious/noExplicitAny: each one knows the value it made.
export type Decoders = Record<string, (value: any) => any>;

type DistributiveOmit<T, Key extends PropertyKey> = T extends unknown ? Omit<T, Key> : never;

export class LoadError extends Error {
	constructor(readonly error: AppError) {
		super(error.message);
	}
}

const uses = (raw: Partial<Record<keyof Uses, unknown>> = {}): Uses => ({
	dependencies: new Set(raw.dependencies as string[]),
	params: new Set(raw.params as string[]),
	search_params: new Set(raw.search_params as string[]),
	parent: !!raw.parent,
	route: !!raw.route,
	url: !!raw.url,
});

/** Runs the server `load` functions of a page. `wanted` says which, from the root layout down. */
export async function loadServerData(
	url: URL,
	wanted: boolean[],
	decoders: Decoders,
): Promise<ServerAnswer> {
	const address = new URL(url);
	address.hash = "";
	address.pathname = `${url.pathname.replace(/\/$/, "")}/__data.json`;
	if (url.pathname.endsWith("/")) address.searchParams.append("x-sveltekit-trailing-slash", "1");
	address.searchParams.append(
		"x-sveltekit-invalidated",
		wanted.map((want) => (want ? "1" : "0")).join(""),
	);
	const response = await fetch(address.href, { headers: { "x-sveltynx-offline": "1" } });
	const text = await response.text();
	if (!response.ok) {
		const message = response.status === 404 ? "Not Found" : "Internal Error";
		let error: AppError = { status: response.status, message };
		if (response.headers.get("content-type")?.includes("application/json")) {
			error = { ...error, ...JSON.parse(text) };
		}
		throw new LoadError(error);
	}
	return {
		...readAnswer(text, decoders),
		offline: response.headers.has("x-sveltynx-offline"),
	} as ServerAnswer;
}

/** The first line has every node. Each line after it is a promise that was not ready yet. */
export function readAnswer(
	text: string,
	decoders: Decoders,
): DistributiveOmit<ServerAnswer, "offline"> {
	const [first, ...later] = text
		.split("\n")
		.filter((line) => line.trim())
		.map((line) => JSON.parse(line));
	if (first.type === "redirect") return first;

	const promises = new Map<
		unknown,
		{ resolve(value: unknown): void; reject(error: unknown): void }
	>();
	const read = (data: never) =>
		unflatten(data, {
			...decoders,
			Promise: (id: unknown) => {
				const promise = new Promise((resolve, reject) => promises.set(id, { resolve, reject }));
				promise.catch(() => {});
				return promise;
			},
		});
	const nodes = first.nodes.map((node: { type: string; data: never; uses: object } | null) =>
		node?.type === "data" ? { type: "data", data: read(node.data), uses: uses(node.uses) } : node,
	);
	for (const { id, data, error } of later) {
		const promise = promises.get(id);
		if (error) promise?.reject(read(error as never));
		else promise?.resolve(read(data as never));
	}
	return { type: "data", nodes };
}

/** Runs a form action on the server. */
export async function runAction(
	action: URL,
	body: URLSearchParams | FormData,
	signal: AbortSignal,
	decoders: Decoders,
): Promise<ActionResult> {
	const response = await fetch(action.href, {
		method: "POST",
		// SvelteKit refuses a form from another site, and the app belongs to this one.
		headers: { accept: "application/json", "x-sveltekit-action": "true", origin: action.origin },
		body,
		signal,
	});
	const text = await response.text();
	let result: (ActionResult & { data?: unknown }) | undefined;
	try {
		result = JSON.parse(text);
	} catch {
		// A proxy or a crash answers with a page.
	}
	if (!result?.type) {
		const message = (result as { message?: string } | undefined)?.message ?? response.statusText;
		throw new LoadError({ status: response.status, message: message || "Internal Error" });
	}
	if (typeof result.data === "string") result.data = parse(result.data, decoders);
	if (result.type === "error" || result.type === "failure") result.status = response.status;
	return result;
}
