<script>
	import { page, setPage } from './state.js';
	import DefaultError from './DefaultError.svelte';
	import Outlet from './Outlet.svelte';

	let { router } = $props();

	setPage(page);
	// svelte-ignore state_referenced_locally
	const { nodes } = router.loader.manifest;
	const content = $derived(router.top?.content.value);
	// The outermost layout is around all screens, so it and what it holds stay between them.
	const Layout = $derived(content?.branch[0] && nodes[content.branch[0].node].component);
</script>

{#if content}
	{#if Layout}
		<Layout data={content.branch[0].data} params={content.params}><Outlet {router} /></Layout>
	{:else if content.branch.length || !content.error}
		<Outlet {router} />
	{:else}
		<DefaultError />
	{/if}
{/if}

<style>
	/* What a page looks like before the app names its own colors: `--screen-background`
	   and `--screen-color`. `web.css` has the same. */
	:global(.light) {
		--sveltynx-background: #ffffff;
		--sveltynx-backdrop: #d4d4d4;
		color: var(--screen-color, #000000);
	}
	:global(.dark) {
		--sveltynx-background: #000000;
		--sveltynx-backdrop: #000000;
		color: var(--screen-color, #ffffff);
	}
	/* A desktop window has the system's material behind the page, which shows unless the app
	   names a background. */
	:global(.desktop) {
		--sveltynx-background: transparent;
	}

	/* What the controls drawn in a desktop window look like: AppKit's on macOS, Fluent's elsewhere.
	   The window sets `--sx-accent` and what goes with it from the system's accent color. */
	:global(.macos) {
		--sx-font-size: 13px;
		--sx-control-height: 24px;
		--sx-control-radius: 7px;
		--sx-control-padding: 12px;
		--sx-text: rgba(0, 0, 0, 0.85);
		--sx-text-secondary: rgba(0, 0, 0, 0.5);
		--sx-control-fill: rgba(0, 0, 0, 0.06);
		--sx-control-hover: rgba(0, 0, 0, 0.09);
		--sx-control-down: rgba(0, 0, 0, 0.14);
		--sx-control-border: rgba(0, 0, 0, 0.04);
		--sx-subtle-hover: rgba(0, 0, 0, 0.06);
		--sx-field-fill: rgba(255, 255, 255, 0.7);
		--sx-field-border: rgba(0, 0, 0, 0.14);
		--sx-field-edge: rgba(0, 0, 0, 0.14);
		--sx-track: rgba(0, 0, 0, 0.1);
		--sx-switch-off: rgba(0, 0, 0, 0.14);
		--sx-switch-border: transparent;
		--sx-thumb: #ffffff;
		--sx-thumb-off: #ffffff;
		--sx-box-fill: rgba(255, 255, 255, 0.8);
		--sx-box-border: rgba(0, 0, 0, 0.22);
		--sx-selected: #ffffff;
		--sx-separator: rgba(0, 0, 0, 0.1);
	}
	:global(.macos-dark) {
		--sx-text: rgba(255, 255, 255, 0.85);
		--sx-text-secondary: rgba(255, 255, 255, 0.55);
		--sx-control-fill: rgba(255, 255, 255, 0.1);
		--sx-control-hover: rgba(255, 255, 255, 0.14);
		--sx-control-down: rgba(255, 255, 255, 0.2);
		--sx-control-border: rgba(255, 255, 255, 0.06);
		--sx-subtle-hover: rgba(255, 255, 255, 0.08);
		--sx-field-fill: rgba(255, 255, 255, 0.06);
		--sx-field-border: rgba(255, 255, 255, 0.14);
		--sx-field-edge: rgba(255, 255, 255, 0.14);
		--sx-track: rgba(255, 255, 255, 0.12);
		--sx-switch-off: rgba(255, 255, 255, 0.16);
		--sx-box-fill: rgba(255, 255, 255, 0.12);
		--sx-box-border: rgba(255, 255, 255, 0.2);
		--sx-selected: rgba(255, 255, 255, 0.22);
		--sx-separator: rgba(255, 255, 255, 0.1);
	}
	:global(.windows),
	:global(.linux) {
		--sx-font-size: 14px;
		--sx-control-height: 32px;
		--sx-control-radius: 4px;
		--sx-control-padding: 12px;
		--sx-text: rgba(0, 0, 0, 0.9);
		--sx-text-secondary: rgba(0, 0, 0, 0.61);
		--sx-control-fill: rgba(255, 255, 255, 0.7);
		--sx-control-hover: rgba(249, 249, 249, 0.5);
		--sx-control-down: rgba(249, 249, 249, 0.3);
		--sx-control-border: rgba(0, 0, 0, 0.1);
		--sx-subtle-hover: rgba(0, 0, 0, 0.04);
		--sx-field-fill: rgba(255, 255, 255, 0.7);
		--sx-field-border: rgba(0, 0, 0, 0.08);
		--sx-field-edge: rgba(0, 0, 0, 0.45);
		--sx-track: rgba(0, 0, 0, 0.45);
		--sx-switch-off: transparent;
		--sx-switch-border: rgba(0, 0, 0, 0.61);
		--sx-thumb: var(--sx-on-accent);
		--sx-thumb-off: rgba(0, 0, 0, 0.61);
		--sx-box-fill: rgba(0, 0, 0, 0.02);
		--sx-box-border: rgba(0, 0, 0, 0.61);
		--sx-selected: rgba(0, 0, 0, 0.04);
		--sx-separator: rgba(0, 0, 0, 0.08);
	}
	:global(.windows-dark),
	:global(.linux-dark) {
		--sx-text: #ffffff;
		--sx-text-secondary: rgba(255, 255, 255, 0.79);
		--sx-control-fill: rgba(255, 255, 255, 0.06);
		--sx-control-hover: rgba(255, 255, 255, 0.08);
		--sx-control-down: rgba(255, 255, 255, 0.03);
		--sx-control-border: rgba(255, 255, 255, 0.09);
		--sx-subtle-hover: rgba(255, 255, 255, 0.06);
		--sx-field-fill: rgba(255, 255, 255, 0.06);
		--sx-field-border: rgba(255, 255, 255, 0.08);
		--sx-field-edge: rgba(255, 255, 255, 0.54);
		--sx-track: rgba(255, 255, 255, 0.54);
		--sx-switch-border: rgba(255, 255, 255, 0.79);
		--sx-thumb-off: rgba(255, 255, 255, 0.79);
		--sx-box-fill: rgba(0, 0, 0, 0.1);
		--sx-box-border: rgba(255, 255, 255, 0.79);
		--sx-selected: rgba(255, 255, 255, 0.06);
		--sx-separator: rgba(255, 255, 255, 0.08);
	}
</style>
