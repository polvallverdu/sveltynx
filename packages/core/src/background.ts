/**
 * The background thread's entry. The app runs on the main thread, so this half of the bundle holds
 * only the bridge to what that thread lacks. `bridge.ts` calls it.
 */
import type { Calls, FetchRequest, FetchResponse } from "./bridge.js";

interface Context {
	addEventListener(type: string, listener: (event: { data: unknown }) => void): void;
	dispatchEvent(event: { type: string; data: unknown }): void;
}
// The engine passes these in. They are not properties of the global object.
declare const lynx: { getCoreContext(): Context; fetch: typeof fetch };
declare const NativeModules: Record<
	string,
	Record<string, (...args: unknown[]) => void> | undefined
>;
declare function fetch(
	url: string,
	init: object,
): Promise<{
	url: string;
	status: number;
	statusText: string;
	headers: { forEach(visit: (value: string, name: string) => void): void };
	text(): Promise<string>;
}>;

const calls: {
	[Name in keyof Calls]: (
		...args: Parameters<Calls[Name]>
	) => ReturnType<Calls[Name]> | Promise<ReturnType<Calls[Name]>>;
} = {
	async fetch({ url, method, headers, body }: FetchRequest): Promise<FetchResponse> {
		const response = await lynx.fetch(url, {
			method,
			// Lynx looks for this name in this case only, and adds one for plain text if it finds none.
			headers: Object.fromEntries(
				headers.map(([name, value]) => [name === "content-type" ? "Content-Type" : name, value]),
			),
			...(body === undefined ? {} : { body }),
		});
		// The phone's side reports a lost connection this way.
		if (!response.status) throw new Error(response.statusText || "Network request failed");
		const answered: [string, string][] = [];
		response.headers.forEach((value, name) => void answered.push([name, value]));
		return {
			url: response.url || url,
			status: response.status,
			statusText: response.statusText,
			headers: answered,
			body: await response.text(),
		};
	},
	phone(method, ...args) {
		const module = NativeModules.Sveltynx;
		// Lynx Explorer and the web preview do not have it.
		if (typeof module?.[method] !== "function") return undefined;
		if (method !== "openUrl") return void module[method](...args);
		return new Promise((resolve) => module.openUrl?.(...args, resolve));
	},
};

const context = lynx.getCoreContext();
context.addEventListener("sveltynx:call", async ({ data }) => {
	const { id, name, args } = data as { id: number; name: keyof Calls; args: never };
	let answer: { result?: unknown } | { error: string };
	try {
		answer = { result: await (calls[name] as (...args: never[]) => unknown)(...(args as never[])) };
	} catch (error) {
		answer = { error: error instanceof Error ? error.message : String(error) };
	}
	context.dispatchEvent({ type: "sveltynx:answer", data: { id, ...answer } });
});
