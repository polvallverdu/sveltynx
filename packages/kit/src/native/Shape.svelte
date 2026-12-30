<script>
	import { gridOf } from '../viewbox.js';

	let { path, viewBox, fill = false, strokeWidth = 2, class: className = '', style = '' } = $props();

	const grid = $derived(gridOf(viewBox));
	// A path that starts with `m` starts from the corner, not from where the one before it ended. A grid of 0
	// has nothing to draw, and the phone takes a 0 for an icon's grid.
	const lines = $derived(grid.includes(0) ? '' : [path].flat().map((line) => `M0 0${line}`).join(''));
</script>

<native-icon
	path={lines}
	grid-width={grid[0]}
	grid-height={grid[1]}
	line={strokeWidth}
	filled={fill}
	class={className}
	{style}
/>
