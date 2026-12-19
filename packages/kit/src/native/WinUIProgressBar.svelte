<script>
	import { requireWinUI } from './winui-context.js';

	// ProgressBar. `value` runs from 0 to 1; without one it is indeterminate.
	let { value, label = '', class: className = '', style = '' } = $props();
	requireWinUI('ProgressBar');
</script>

<native-winui-progress
	value={value ?? ''}
	variant="bar"
	{label}
	class={className}
	style="align-self: stretch; height: 12px; {style}"
/>
