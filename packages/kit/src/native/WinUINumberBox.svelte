<script>
	import { requireWinUI } from './winui-context.js';

	// NumberBox, with WinUI's inline spin buttons. It keeps `value` between `min` and `max`.
	let { value = $bindable(0), onChange, min, max, step = 1, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('NumberBox');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-number-box
	{value}
	{step}
	{label}
	{disabled}
	{...min != null && { min }}
	{...max != null && { max }}
	class={className}
	style="width: 140px; height: 32px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
