<script>
	import { requireAppKit } from './appkit-context.js';

	// NSSlider. A `step` that makes 21 stops or fewer shows tick marks and stops only on them.
	let { value = $bindable(0), onChange, min = 0, max = 1, step = 0, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireAppKit('Slider');
	const ticks = $derived(step > 0 && (max - min) / step + 1 <= 21);

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-appkit-slider
	{value}
	{min}
	{max}
	{step}
	{label}
	{disabled}
	class={className}
	style="height: {ticks ? 32 : 24}px; align-self: stretch; {style}"
	onchange={(event) => set(event.detail.value)}
/>
