<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, currentPage = $bindable(), onPageChange, ...props } = $props();
</script>

<Node
	kind="HorizontalPager"
	props={{ ...props, currentPage }}
	{modifiers}
	{children}
	onchange={(event) => {
		currentPage = event.detail.value;
		onPageChange?.(currentPage);
	}}
/>
