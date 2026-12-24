<!-- A picture of a person, with their initials while it loads, or if it does not. -->
<script lang="ts">
	import { Image, Text, View } from '@sveltynx/kit/components';

	interface Props {
		/** An imported picture, or an address. */
		src?: string;
		/** Who it is. The first letters of the first two words are the initials. */
		name: string;
		size?: keyof typeof sizes;
		class?: string;
	}
	let { src, name, size = 'default', class: className = '' }: Props = $props();

	const sizes = { sm: 'h-8 w-8', default: 'h-10 w-10', lg: 'h-14 w-14' };
	const texts = { sm: 'text-xs', default: 'text-sm', lg: 'text-lg' };

	const initials = $derived(
		name
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map((word) => [...word][0] ?? '')
			.join('')
			.toUpperCase()
	);

	// What happened to this `src`. A new `src` starts over.
	let result = $state<{ src?: string; ok: boolean }>();
	const loaded = $derived(result?.src === src && result?.ok === true);
	const failed = $derived(result?.src === src && result?.ok === false);
</script>

<View
	class="relative flex items-center justify-center overflow-hidden rounded-full bg-muted {sizes[size]} {className}"
	role="img"
	aria-label={name}
>
	{#if !loaded}<Text class="font-medium text-muted-foreground {texts[size]}">{initials}</Text>{/if}
	{#if src && !failed}
		<Image
			{src}
			aria-hidden="true"
			class="absolute left-0 top-0 h-full w-full rounded-full"
			onload={() => (result = { src, ok: true })}
			onerror={() => (result = { src, ok: false })}
		/>
	{/if}
</View>
