<!-- A tinted surface that blurs what is behind it, for bars that float over a page. -->
<script lang="ts">
	import { Blur } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		children?: Snippet;
		/** How many pixels of blur. Before Android 12 the phone cannot blur what is behind, and only the tint shows. */
		blur?: number;
		/** The width in pixels of an edge that bends what is behind it, on Android 13 and later. 16 suits a button. */
		lens?: number;
		class?: string;
	}
	let { children, blur = 20, lens = 0, class: className = '' }: Props = $props();
</script>

<Blur radius={blur} {lens} class="bg-glass {className}">{@render children?.()}</Blur>
