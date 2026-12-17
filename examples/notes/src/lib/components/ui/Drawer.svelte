<!-- A menu that comes from the left. Put it in the outermost layout, around everything else. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { DrawerHost } from '@sveltynx/kit/components';

	interface Props {
		/** Whether the menu is open. Use `bind:open`, or `getDrawer()` in a page. */
		open?: boolean;
		/** On the phone, the page behind gets smaller while the menu is open. `false` only darkens it. */
		shrink?: boolean;
		/** The page slides away as a card and the menu is under it. The default on iOS, and only there. */
		reveal?: boolean;
		/** What is in the menu. */
		drawer: Snippet;
		children: Snippet;
		class?: string;
	}
	let { open = $bindable(false), shrink = true, reveal, drawer, children, class: className = '' }: Props = $props();
</script>

<DrawerHost bind:open {shrink} {reveal} {drawer} {children} class="rounded-r-2xl bg-card {className}" />
