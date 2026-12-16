<script>
	let { path, size = 24, class: className = '', style = '' } = $props();
</script>

<svg
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	class={className}
	style="flex-shrink: 0; width: {size}px; height: {size}px; {style}"
>
	{#each [path].flat() as d (d)}<path {d} />{/each}
</svg>
