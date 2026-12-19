<script>
	import { requireWinUI, textWidth } from './winui-context.js';

	// SelectorBar: one of a few `options` ({ value, label }) side by side, with the selection underlined.
	let { options = [], value = $bindable(), onChange, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('SelectorBar');
	const width = $derived(options.reduce((sum, option) => sum + textWidth(option.label ?? option.value) + 28, 8));

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-selector-bar
	options={JSON.stringify(options)}
	value={value ?? ''}
	{label}
	{disabled}
	class={className}
	style="width: {width}px; height: 48px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
