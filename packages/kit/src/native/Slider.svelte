<script>
	import { stepOf, stepsIn, valueAt } from '../slider.js';

	let {
		value = $bindable(),
		min = 0,
		max = 100,
		step = 1,
		disabled = false,
		onchange,
		'aria-label': label,
		'aria-valuetext': text,
		class: className = '',
		style = ''
	} = $props();

	const range = $derived({ min, max, step });
	// As on the web, it starts in the middle.
	const at = $derived(stepOf(value ?? (min + max) / 2, range));
	const read = (event) => valueAt(event.detail.step, range);
</script>

<native-slider
	steps={stepsIn(range)}
	step={at}
	is-disabled={disabled}
	aria-label={label}
	value-text={text ?? null}
	class="sveltynx-slider {className}"
	style="{disabled ? 'opacity: 0.5; ' : ''}{style}"
	onmoved={(event) => (value = read(event))}
	onsettled={(event) => onchange?.(read(event))}
/>

<style>
	.sveltynx-slider {
		width: 100%;
		height: 48px;
		color: var(--slider-color, var(--primary, #808080));
		background-color: var(--slider-track-color, var(--input, #d4d4d8));
	}
</style>
