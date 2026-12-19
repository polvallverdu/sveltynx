<script>
	import { requireAppKit, textWidth } from './appkit-context.js';

	// NSSegmentedControl that selects one. `options` are { value, label, symbol }: a `symbol` is an SF
	// Symbol shown in place of the label, which becomes its tooltip.
	let { options = [], value = $bindable(), onChange, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireAppKit('SegmentedControl');
	const width = $derived(options.reduce((sum, option) => sum + (option.symbol ? 32 : textWidth(option.label ?? option.value) + 22), 4));

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-appkit-segmented-control
	options={JSON.stringify(options)}
	value={value ?? ''}
	{label}
	{disabled}
	class={className}
	style="width: {width}px; height: 28px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
