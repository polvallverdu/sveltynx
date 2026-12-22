<script>
	import { gridOf } from '../viewbox.js';

	let { path, viewBox, fill = false, strokeWidth = 2, class: className = '', style = '' } = $props();

	const grid = $derived(gridOf(viewBox));
</script>

<svg
	viewBox="0 0 {grid[0]} {grid[1]}"
	preserveAspectRatio="none"
	fill={fill ? 'currentColor' : 'none'}
	stroke={fill ? 'none' : 'currentColor'}
	stroke-width={strokeWidth}
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	class={className}
	style="flex-shrink: 0; {style}"
>
	<path d={[path].flat().join('')} vector-effect="non-scaling-stroke" />
</svg>
