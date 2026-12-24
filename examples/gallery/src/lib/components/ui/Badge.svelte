<!-- A small label, such as a status or a count. -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		/** The text. */
		children?: Snippet;
		variant?: keyof typeof boxes;
		class?: string;
	}
	let { children, variant = 'default', class: className = '' }: Props = $props();

	const boxes = {
		default: 'bg-primary',
		secondary: 'bg-secondary',
		destructive: 'bg-destructive',
		outline: 'border border-border'
	};
	const texts = {
		default: 'text-primary-foreground',
		secondary: 'text-secondary-foreground',
		destructive: 'text-destructive-foreground',
		outline: 'text-foreground'
	};
</script>

<View class="flex h-6 flex-row items-center justify-center rounded-full px-3 {boxes[variant]} {className}">
	<Text class="text-xs font-medium {texts[variant]}">{@render children?.()}</Text>
</View>
