<script>
	import { requireWinUI } from './winui-context.js';

	// ProgressRing. `value` runs from 0 to 1; without one it spins.
	let { value, size = 32, label = '', class: className = '', style = '' } = $props();
	requireWinUI('ProgressRing');
</script>

<native-winui-progress
	value={value ?? ''}
	variant="ring"
	{label}
	class={className}
	style="width: {size}px; height: {size}px; flex-shrink: 0; {style}"
/>
