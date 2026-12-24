<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends HTMLInputAttributes {
		value?: string;
		label?: string;
		/** What is wrong with the value. */
		error?: string;
	}
	let { value = $bindable(''), label, error, ...rest }: Props = $props();
</script>

<View class="field">
	{#if label}<Text class="label">{label}</Text>{/if}
	<input bind:value aria-label={label} class="input" class:wrong={error} {...rest} />
	{#if error}<Text class="error" role="alert">{error}</Text>{/if}
</View>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.label {
		font-size: 14px;
		font-weight: 500;
		line-height: 20px;
		color: var(--foreground);
	}
	.input {
		height: 48px;
		border: 1px solid var(--input);
		border-radius: var(--radius-lg);
		background-color: var(--background);
		padding: 0 12px;
		font-size: 16px;
		color: var(--foreground);
	}
	.wrong {
		border-color: var(--destructive);
	}
	.error {
		font-size: 14px;
		line-height: 20px;
		color: var(--destructive);
	}
</style>
