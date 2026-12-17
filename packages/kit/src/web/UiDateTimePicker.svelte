<script>
	import { shownDate, shownTime } from '../date-time.js';

	let { value = $bindable(Date.now()), onValueChange, mode = 'date', label, disabled = false, class: className = '' } = $props();
	const types = { date: 'date', time: 'time', datetime: 'datetime-local' };
	const shown = $derived(
		mode === 'date' ? shownDate(value) : mode === 'time' ? shownTime(value) : `${shownDate(value)}T${shownTime(value)}`
	);

	function read(text) {
		if (!text) return;
		const next = new Date(value);
		const [day, time] = mode === 'time' ? [undefined, text] : text.split('T');
		if (day) {
			const [year, month, date] = day.split('-').map(Number);
			next.setFullYear(year, month - 1, date);
		}
		if (time) {
			const [hour, minute] = time.split(':').map(Number);
			next.setHours(hour, minute, 0, 0);
		}
		value = next.getTime();
		onValueChange?.(value);
	}
</script>

<label class={className} style="display: flex; align-items: center; gap: 12px; min-height: 44px">
	{#if label}<span style="flex: 1">{label}</span>{/if}
	<input
		type={types[mode]}
		value={shown}
		{disabled}
		aria-label={label ? undefined : mode}
		style="min-height: 36px; font: inherit"
		onchange={(event) => read(event.currentTarget.value)}
	/>
</label>
