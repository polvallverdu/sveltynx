// Svelte's compiled output imports these. The playground loads them for code compiled in the
// browser; Svelte ships no types for them.
declare module "svelte/internal/client";
declare module "svelte/internal/disclose-version";
declare module "svelte/internal/init-operations";
declare module "svelte/internal/flags/legacy";
declare module "svelte/internal/flags/async";

// Tailwind has no types for its inside. This is the part that `tailwind.ts` uses.
declare module "tailwindcss/lib/processTailwindFeatures" {
	type Content = { content: string; extension: string };
	type Setup = (tools: {
		createContext(config: unknown, content: Content[]): unknown;
	}) => () => unknown;
	const features: {
		default(setup: Setup): (root: import("postcss").Root, result: object) => Promise<void>;
	};
	export default features;
}
