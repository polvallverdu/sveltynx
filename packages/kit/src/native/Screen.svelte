<script>
	import { setContext } from 'svelte';
	import DefaultError from './DefaultError.svelte';
	import { setPage } from './state.js';
	import { SCREEN } from './tab.js';

	let { router, entry } = $props();

	// svelte-ignore state_referenced_locally
	setPage(entry.page);
	// svelte-ignore state_referenced_locally
	setContext(SCREEN, entry);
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
			<svelte:boundary onerror={(error) => router.showError(entry, error, index + 1)}>
				<Layout data={data(index + 2)} params={content.params}>{@render inside(index + 1)}</Layout>
				{#snippet failed()}{/snippet}
			</svelte:boundary>
		{:else}
			{@render inside(index + 1)}
		{/if}
	{:else if Page}
		<!-- An error while it draws leads to `+error.svelte`, as one in its `load` does. -->
		<svelte:boundary onerror={(error) => router.showError(entry, error)}>
			<Page data={data()} params={content.params} form={entry.form.value} />
			{#snippet failed()}{/snippet}
		</svelte:boundary>
	{:else if content.error}
		<ErrorPage error={content.error} />
	{/if}
{/snippet}

{@render inside(0)}
