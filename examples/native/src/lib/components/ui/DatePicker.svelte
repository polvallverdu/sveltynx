<!-- A field that opens the phone's own picker for a day, a time, or both. -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { dismiss, pickDate, pickDateTime, pickTime, toLocalText } from '@sveltynx/dialogs';
	import { onDestroy } from 'svelte';

	interface Props {
		/** A moment. The user sees and chooses it in the phone's time zone. */
		value?: Date | null;
		mode?: 'date' | 'time' | 'datetime';
		label?: string;
		placeholder?: string;
		/** How the value is shown. The phone has no `Intl`, so the default is as in `2026-12-17 09:40`. */
		format?: (value: Date) => string;
		/** Its name in a form, which gets what an HTML field of this kind sends, such as `2026-12-17`. */
		name?: string;
		minimumDate?: Date | null;
		maximumDate?: Date | null;
		/** The user's own setting, without it. */
		is24Hour?: boolean;
		disabled?: boolean;
		onchange?: (value: Date) => void;
		class?: string;
	}

	let {
		value = $bindable(),
		mode = 'date',
		label,
		placeholder = 'Choose',
		format = (value) => toLocalText(value, mode).replace('T', ' '),
		name,
		minimumDate,
		maximumDate,
		is24Hour,
		disabled = false,
		onchange,
		class: className = ''
	}: Props = $props();

	const shown = $derived(value ? format(value) : '');
	let isOpen = false;

	async function open() {
		const pick = { date: pickDate, time: pickTime, datetime: pickDateTime }[mode];
		const hours = is24Hour === undefined ? {} : { is24Hour };
		isOpen = true;
		const chosen = await pick({ value, minimumDate, maximumDate, title: label ?? placeholder, ...hours });
		isOpen = false;
		if (!chosen) return;
		value = chosen;
		onchange?.(chosen);
	}
	// The picker is not part of the page, so it would stay when the page goes away.
	onDestroy(() => {
		if (isOpen) dismiss();
	});
</script>

<View class="flex flex-col gap-2 {className}">
	{#if label}<Text class="text-sm font-medium text-foreground">{label}</Text>{/if}
	<button
		type="button"
		{disabled}
		aria-label="{label ? `${label}: ` : ''}{shown || placeholder}"
		class="flex h-12 flex-row items-center justify-between rounded-lg border border-border px-3 {disabled
			? 'opacity-50'
			: ''}"
		ontap={open}
	>
		<Text class="flex-1 text-base {value ? 'text-foreground' : 'text-muted-foreground'}">
			{shown || placeholder}
		</Text>
		<View class="arrow border-muted-foreground" />
	</button>
	{#if name}<input type="hidden" {name} value={value ? toLocalText(value, mode) : ''} />{/if}
</View>

<style>
	.arrow {
		width: 9px;
		height: 9px;
		margin: -4px 4px 0 8px;
		border-style: solid;
		border-width: 0 2px 2px 0;
		transform: rotate(45deg);
	}
</style>
