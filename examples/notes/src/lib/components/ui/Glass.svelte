<!-- A tinted surface that blurs what is behind it, for bars that float over a page. -->
<script lang="ts">
	import { Blur } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		children?: Snippet;
		/** How many pixels of blur. Before Android 12 the phone cannot blur what is behind, and only the tint shows. */
		blur?: number;
		class?: string;
	}
	let { children, blur = 20, class: className = '' }: Props = $props();
</script>

<Blur radius={blur} class="bg-glass {className}">{@render children?.()}</Blur>
