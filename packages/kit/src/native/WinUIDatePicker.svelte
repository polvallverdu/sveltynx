<script>
	import { requireWinUI } from './winui-context.js';

	// DatePicker and TimePicker. `value` is a moment in milliseconds since 1970, as `Date.now()` gives it.
	// `mode` is `date`, `time` or `datetime`; `variant: "calendar"` shows a CalendarView instead.
	let {
		value = $bindable(Date.now()),
		onChange,
		mode = 'date',
		variant = 'picker',
		min,
		max,
		label = '',
		disabled = false,
		class: className = '',
		style = ''
	} = $props();
	requireWinUI('DatePicker');
	const width = { date: 296, time: 242, datetime: 546 };
	const size = $derived(variant === 'calendar' ? 'width: 300px; height: 340px' : `width: ${width[mode]}px; height: 32px`);

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-date-picker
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
