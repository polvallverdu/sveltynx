<script>
	import { requireAppKit } from './appkit-context.js';

	// NSDatePicker. `value` is a moment in milliseconds since 1970, as `Date.now()` gives it. `mode` is
	// `date`, `time` or `datetime`. `variant` is `stepper` (a field with arrows), `field` or `graphical`
	// (a calendar, and a clock with `time`).
	let {
		value = $bindable(Date.now()),
		onChange,
		mode = 'date',
		variant = 'stepper',
		min,
		max,
		label = '',
		disabled = false,
		class: className = '',
		style = ''
	} = $props();
	requireAppKit('DatePicker');
	const field = { date: 96, time: 72, datetime: 162 };
	const size = $derived(
		variant === 'graphical'
			? `width: ${mode === 'datetime' ? 278 : 139}px; height: 148px`
			: `width: ${field[mode] + (variant === 'stepper' ? 18 : 0)}px; height: 24px`
	);

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-appkit-date-picker
	{value}
	{mode}
	{variant}
	{label}
	{disabled}
	{...min != null && { min }}
	{...max != null && { max }}
	class={className}
	style="{size}; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
