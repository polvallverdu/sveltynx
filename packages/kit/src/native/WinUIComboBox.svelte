<script>
	import { requireWinUI, textWidth } from './winui-context.js';

	// ComboBox: chooses one of `options` ({ value, label, disabled }).
	let { options = [], value = $bindable(), onChange, placeholder = '', label = '', disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('ComboBox');
	const widest = $derived(Math.max(textWidth(placeholder), ...options.map((option) => textWidth(option.label ?? option.value))));

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-combo-box
	options={JSON.stringify(options)}
	value={value ?? ''}
	{placeholder}
	{label}
	{disabled}
	class={className}
	style="width: {Math.max(120, widest + 52)}px; height: 32px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
