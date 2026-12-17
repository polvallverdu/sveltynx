<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';

	interface Props extends HTMLTextareaAttributes {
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
	<textarea
		bind:value
		aria-label={label}
		class="h-32 rounded-lg border bg-background px-3 py-3 text-base text-foreground {error
			? 'border-destructive'
			: 'border-input'}"
		{...rest}
	></textarea>
	{#if error}<text class="text-sm text-destructive" role="alert">{error}</text>{/if}
</view>
