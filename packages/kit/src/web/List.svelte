<script>
	let {
		items,
		key = (item, index) => item?.id ?? index,
		row,
		header,
		estimatedHeight = 64,
		onend,
		class: className = '',
		style
	} = $props();

	const watchEnd = (node) => {
		const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && onend?.(), {
			rootMargin: '400px'
		});
		observer.observe(node);
		return () => observer.disconnect();
	};
</script>

<div class="sveltynx-list {className}" {style} role="list">
	{@render header?.()}
	{#each items as item, index (key(item, index))}
		<!-- The browser skips the rows out of sight, so a long list stays quick. -->
		<div class="sveltynx-row" style="contain-intrinsic-size: auto {estimatedHeight}px" role="listitem">
			{@render row(item, index)}
		</div>
	{/each}
	{#key items.length}<div {@attach watchEnd}></div>{/key}
</div>

<style>
	.sveltynx-list {
		overflow-y: auto;
	}
	.sveltynx-row {
		content-visibility: auto;
	}
</style>
