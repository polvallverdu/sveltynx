<script>
	import DefaultError from './DefaultError.svelte';
	import { setPage } from './state.js';

	let { router, entry } = $props();

	// svelte-ignore state_referenced_locally
	setPage(entry.page);
	// svelte-ignore state_referenced_locally
	const { nodes, errors } = router.loader.manifest;
	const content = $derived(entry.content.value);
	// The outermost layout is around the whole stack.
	const layouts = $derived(
		content.branch.slice(1, content.errorAt ? content.errorAt.layouts : content.branch.length - 1)
	);
	const data = (count) => Object.assign({}, ...content.branch.slice(0, count).map((node) => node?.data));
	const Page = $derived(content.error ? null : nodes[content.route.leaf].component);
	const ErrorPage = $derived(errors[content.errorAt?.page] ?? DefaultError);
</script>

{#snippet inside(index)}
	{#if index < layouts.length}
		{@const Layout = layouts[index] && nodes[layouts[index].node].component}
		{#if Layout}
			<Layout data={data(index + 2)} params={content.params}>{@render inside(index + 1)}</Layout>
		{:else}
			{@render inside(index + 1)}
		{/if}
	{:else if Page}
		<Page data={data()} params={content.params} form={entry.form.value} />
	{:else}
		<ErrorPage error={content.error} />
	{/if}
{/snippet}

{@render inside(0)}
