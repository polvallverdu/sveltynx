<script>
	import { requireWinUI, textWidth } from './winui-context.js';

	// CheckBox, with its label.
	let { value = $bindable(false), onChange, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('CheckBox');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-check-box
	{value}
	{label}
	{disabled}
	class={className}
	style="width: {28 + (label ? textWidth(label) + 8 : 0)}px; height: 32px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
