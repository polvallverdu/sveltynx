<!-- A text field with a button that clears it. -->
<script lang="ts">
	import { Icon, View } from '@sveltynx/kit/components';
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Input from './Input.svelte';

	interface Props extends HTMLInputAttributes {
		value?: string;
		/** Called after the clear button emptied the field. */
		onclear?: () => void;
		class?: string;
	}
	let {
		value = $bindable(''),
		placeholder = 'Search',
		onclear,
		class: className = '',
		...rest
	}: Props = $props();

	function clear() {
		value = '';
		onclear?.();
	}
</script>

<View class="relative {className}">
	<Input bind:value {placeholder} aria-label={placeholder} style="padding-right: 48px" {...rest} />
	{#if value}
		<button
			type="button"
			aria-label="Clear"
			class="absolute right-0 top-0 flex h-12 w-12 items-center justify-center active:opacity-80"
			ontap={clear}
		>
			<Icon path={['M18 6L6 18', 'M6 6l12 12']} class="text-muted-foreground" />
		</button>
	{/if}
</View>
