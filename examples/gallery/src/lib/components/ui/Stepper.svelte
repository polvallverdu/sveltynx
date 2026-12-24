<!-- A number with a button to lower it and a button to raise it. -->
<script lang="ts">
	import { Icon, Text, View } from '@sveltynx/kit/components';

	interface Props {
		value?: number;
		min?: number;
		max?: number;
		/** How much a tap adds or takes. */
		step?: number;
		label?: string;
		/** Its name in a form, which gets the number. */
		name?: string;
		disabled?: boolean;
		onchange?: (value: number) => void;
		class?: string;
	}

	let {
		value = $bindable(0),
		min,
		max,
		step = 1,
		label,
		name,
		disabled = false,
		onchange,
		class: className = ''
	}: Props = $props();

	const places = (number: number) => (String(number).split('.')[1] ?? '').length;
	const atMin = $derived(min !== undefined && value <= min);
	const atMax = $derived(max !== undefined && value >= max);

	function move(direction: 1 | -1) {
		// 0.1 + 0.2 is not 0.3, so round to the digits that the step and the value have.
		const next = Number((value + direction * step).toFixed(Math.max(places(step), places(value))));
		value = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, next));
		onchange?.(value);
	}
</script>

<View class="flex flex-col gap-2 {className}">
	{#if label}<Text class="text-sm font-medium text-foreground">{label}</Text>{/if}
	<View class="flex flex-row items-center self-start">
		<button
			type="button"
			aria-label={label ? `Decrease ${label}` : 'Decrease'}
			disabled={disabled || atMin}
			class="flex h-12 w-12 items-center justify-center rounded-lg border border-input bg-background active:scale-95 active:opacity-80 {disabled ||
			atMin
				? 'opacity-50'
				: ''}"
			ontap={() => move(-1)}
		>
			<Icon path="M5 12h14" class="text-foreground" />
		</button>
		<Text class="min-w-12 px-2 text-center text-base font-medium text-foreground {disabled ? 'opacity-50' : ''}">
			{value}
		</Text>
		<button
			type="button"
			aria-label={label ? `Increase ${label}` : 'Increase'}
			disabled={disabled || atMax}
			class="flex h-12 w-12 items-center justify-center rounded-lg border border-input bg-background active:scale-95 active:opacity-80 {disabled ||
			atMax
				? 'opacity-50'
				: ''}"
			ontap={() => move(1)}
		>
			<Icon path={['M12 5v14', 'M5 12h14']} class="text-foreground" />
		</button>
	</View>
	{#if name}<input type="hidden" {name} value={value} />{/if}
</View>
