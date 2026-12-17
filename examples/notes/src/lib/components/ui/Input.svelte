<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends HTMLInputAttributes {
		value?: string;
		label?: string;
		/** What is wrong with the value. */
		error?: string;
		class?: string;
	}
	let { value = $bindable(''), label, error, class: className = '', ...rest }: Props = $props();
</script>

<view class="flex flex-col gap-2 {className}">
	{#if label}<text class="text-sm font-medium text-foreground">{label}</text>{/if}
	<input
		bind:value
		aria-label={label}
		class="h-12 rounded-lg border bg-background px-3 text-base text-foreground {error
			? 'border-destructive'
			: 'border-input'}"
		{...rest}
	/>
	{#if error}<text class="text-sm text-destructive" role="alert">{error}</text>{/if}
</view>
