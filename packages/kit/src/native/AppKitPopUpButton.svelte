<script>
	import { requireAppKit, textWidth } from './appkit-context.js';

	// NSPopUpButton. It chooses one of `options` ({ value, label, symbol, disabled }). With `pullsDown` it
	// is a menu instead: it keeps saying `label` and calls `onSelect` with the value of the item chosen.
	let {
		options = [],
		value = $bindable(),
		onChange,
		onSelect,
		label = '',
		symbol = '',
		pullsDown = false,
		disabled = false,
		class: className = '',
		style = ''
	} = $props();
	requireAppKit('PopUpButton');
	const widest = $derived(Math.max(textWidth(label), ...options.map((option) => textWidth(option.label ?? option.value))));

	function changed(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-appkit-pop-up-button
	options={JSON.stringify(options)}
	value={value ?? ''}
	{label}
	{symbol}
	{pullsDown}
	{disabled}
	class={className}
	style="width: {widest + (symbol ? 64 : 44)}px; height: 28px; flex-shrink: 0; {style}"
	onchange={(event) => changed(event.detail.value)}
	onselect={(event) => onSelect?.(event.detail.value)}
/>
