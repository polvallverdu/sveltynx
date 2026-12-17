<!-- A tinted surface that blurs what is behind it, for bars that float over a page. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		children?: Snippet;
		/** How many pixels of blur. Where the phone cannot blur what is behind, only the tint shows. */
		blur?: number;
		class?: string;
	}
	let { children, blur = 20, class: className = '' }: Props = $props();
</script>

<view class="bg-glass {className}" style="backdrop-filter: blur({blur}px)">{@render children?.()}</view>
