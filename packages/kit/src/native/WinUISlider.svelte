<script>
	import { requireWinUI } from './winui-context.js';

	// Slider. A `step` of 0 is continuous.
	let { value = $bindable(0), onChange, min = 0, max = 1, step = 0, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('Slider');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-slider
	{value}
	{min}
	{max}
	{step}
	{label}
	{disabled}
	class={className}
	style="align-self: stretch; min-width: 120px; height: 32px; {style}"
	onchange={(event) => set(event.detail.value)}
/>
