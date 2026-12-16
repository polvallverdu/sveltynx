import { onMount } from "svelte";
import { type GotoOptions, getRouter, type Navigation } from "./router.js";

const during =
	<Listener>(pick: (router: ReturnType<typeof getRouter>) => Set<Listener>) =>
	(listener: Listener): void => {
		onMount(() => {
			const listeners = pick(getRouter());
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		});
	};

export const beforeNavigate = during((router) => router.before);
export const onNavigate = during((router) => router.on);
export const afterNavigate = during<(navigation: Navigation) => void>((router) => router.after);

export const goto = (url: string | URL, options?: GotoOptions): Promise<void> =>
	getRouter().goto(url, options);

export const invalidateAll = (): Promise<void> => getRouter().refresh(() => true, true);
export const refreshAll = invalidateAll;

export function invalidate(resource: string | URL | ((url: URL) => boolean)): Promise<void> {
	const router = getRouter();
	const matches =
		typeof resource === "function"
			? resource
			: (url: URL) => url.href === router.resolve(resource).href;
	return router.refresh(matches, false);
}

export async function preloadData(href: string) {
	const router = getRouter();
	const result = await router.loader.load(router.resolve(href));
	if ("redirect" in result) return { type: "redirect" as const, location: result.redirect };
	const { branch, status } = result.page;
	return {
		type: "loaded" as const,
		status,
		data: Object.assign({}, ...branch.map((node) => node?.data)) as Record<string, unknown>,
	};
}

/** All of the app's code is on the phone already. */
export async function preloadCode(): Promise<void> {}

/** Each screen keeps its own scroll. */
export function disableScrollHandling(): void {}

export async function replaceState(_url: string | URL, state: Record<string, unknown>) {
	const top = getRouter().top;
	if (top) top.state.value = state;
}

export async function pushState(): Promise<never> {
	throw new Error(
		"pushState does not work on the phone yet, because the back button would not undo it. Use a $state, or goto with a page of its own",
	);
}

/** Screens stay alive under the one on top, so there is nothing to save and bring back. */
export function snapshot(): void {}
