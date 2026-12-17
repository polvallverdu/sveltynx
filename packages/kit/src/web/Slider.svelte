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
	const at = $derived(stepOf(value ?? (min + max) / 2, range));
	const part = $derived(at / (stepsIn(range) || 1));
	const read = (event) => stepOf(event.currentTarget.valueAsNumber, range);
</script>

<input
	type="range"
	{min}
	{max}
	{step}
	value={valueAt(at, range)}
	{disabled}
	aria-label={label}
	aria-valuetext={text}
	class="sveltynx-slider {className}"
	style="--sveltynx-part: {part}; {style}"
	oninput={(event) => (value = valueAt(read(event), range))}
	onchange={(event) => onchange?.(valueAt(read(event), range))}
/>

<style>
	.sveltynx-slider {
		--color: var(--slider-color, var(--primary, #808080));
		--track: var(--slider-track-color, var(--input, #d4d4d8));
		box-sizing: border-box;
		width: 100%;
		height: 48px;
		margin: 0;
		padding: 0 8px;
		appearance: none;
		border-radius: 8px;
		background: none;
		cursor: pointer;
		/* A finger that goes up or down scrolls the page. */
		touch-action: pan-y;
	}
	.sveltynx-slider:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.sveltynx-slider::-webkit-slider-runnable-track {
		height: 4px;
		border-radius: 2px;
		background: linear-gradient(
			to right,
			var(--color) calc(100% * var(--sveltynx-part)),
			var(--track) calc(100% * var(--sveltynx-part))
		);
	}
	.sveltynx-slider::-webkit-slider-thumb {
		appearance: none;
		width: 20px;
		height: 20px;
		margin-top: -8px;
		border-radius: 50%;
		background: var(--color);
	}
	.sveltynx-slider::-moz-range-track {
		height: 4px;
		border-radius: 2px;
		background: var(--track);
	}
	.sveltynx-slider::-moz-range-progress {
		height: 4px;
		border-radius: 2px;
		background: var(--color);
	}
	.sveltynx-slider::-moz-range-thumb {
		width: 20px;
		height: 20px;
		border: 0;
		border-radius: 50%;
		background: var(--color);
	}
</style>
