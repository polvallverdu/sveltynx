<script>
	import { requireAppKit } from './appkit-context.js';

	// NSColorWell, which opens the shared color panel. `value` is `#rrggbb` or `#rrggbbaa`; it answers
	// with `#rrggbbaa`. `variant` is `default`, `minimal` or `expanded`.
	let {
		value = $bindable('#000000ff'),
		onChange,
		variant = 'default',
		supportsOpacity = true,
		label = '',
		disabled = false,
		class: className = '',
		style = ''
	} = $props();
	requireAppKit('ColorWell');
	const width = { default: 44, minimal: 38, expanded: 64 };

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-appkit-color-well
	{value}
	{variant}
	{supportsOpacity}
	{label}
	{disabled}
	class={className}
	style="width: {width[variant] ?? 44}px; height: 24px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
