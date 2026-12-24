<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends HTMLInputAttributes {
		/** The fields of a remote form say that it can be a number too. */
		value?: string | number;
		label?: string;
		/** What is wrong with the value. */
		error?: string;
		class?: string;
	}
	let { value = $bindable(''), label, error, class: className = '', ...rest }: Props = $props();
</script>

<View class="flex flex-col gap-2 {className}">
	{#if label}<Text class="text-sm font-medium text-foreground">{label}</Text>{/if}
	<input
		bind:value
		aria-label={label}
		class="h-12 rounded-lg border bg-background px-3 text-base text-foreground {error
			? 'border-destructive'
			: 'border-input'}"
		{...rest}
	/>
	{#if error}<Text class="text-sm text-destructive" role="alert">{error}</Text>{/if}
</View>
