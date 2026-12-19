<script>
	import { requireWinUI } from './winui-context.js';

	// A swatch button whose flyout holds WinUI's ColorPicker. `value` is `#rrggbb` or `#rrggbbaa`; it
	// answers with `#rrggbbaa`.
	let { value = $bindable('#000000ff'), onChange, supportsOpacity = true, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('ColorPicker');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-color-picker
	{value}
	{supportsOpacity}
	{label}
	{disabled}
	class={className}
	style="width: 72px; height: 32px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
