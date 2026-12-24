<!-- A box with a message, such as a notice or a warning. -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		title?: string;
		description?: string;
		/** More below the description. */
		children?: Snippet;
		/** Drawn before the text, such as an `Icon`. */
		icon?: Snippet;
		/** `destructive` is for what went wrong. A screen reader reads it as soon as it shows. */
		variant?: 'default' | 'destructive';
		class?: string;
	}
	let {
		title,
		description,
		children,
		icon,
		variant = 'default',
		class: className = ''
	}: Props = $props();

	const destructive = $derived(variant === 'destructive');
	const said = $derived([title, description].filter(Boolean).join('. ') || undefined);
</script>

<View
	class="flex flex-row gap-3 rounded-lg border p-4 {destructive ? 'border-destructive bg-destructive-subtle' : 'border-border bg-card'} {className}"
	role={destructive ? 'alert' : 'status'}
	aria-label={said}
>
	{@render icon?.()}
	<View class="flex flex-1 flex-col gap-1">
		{#if title}
			<Text class="text-base font-medium {destructive ? 'text-destructive' : 'text-card-foreground'}">{title}</Text>
		{/if}
		{#if description}
			<Text class="text-sm {destructive ? 'text-destructive' : 'text-muted-foreground'}">{description}</Text>
		{/if}
		{@render children?.()}
	</View>
</View>
