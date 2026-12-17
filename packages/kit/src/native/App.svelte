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
</style>
