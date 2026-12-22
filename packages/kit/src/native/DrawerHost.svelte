<script>
	import { onMount, setContext, untrack } from 'svelte';
	import { device } from 'sveltynx/device';
	import { DRAWER } from '../drawer.js';
	import { getRouter } from './router.js';

	let { open = $bindable(false), shrink = true, reveal = device.platform === 'ios', drawer, children, class: className = '' } = $props();

	const router = getRouter();
	setContext(DRAWER, {
		get open() {
			return open;
		},
		set open(value) {
			open = value;
		}
	});

	// On iOS, on the pages after the first one, that drag is for going back. Android goes back from
	// the edge of the screen, which the system takes before the page sees it.
	const isFirst = $derived(device.platform === 'android' || router.stack(router.active.value).length <= 1);

	const close = () => {
		open = false;
	};
	onMount(() => {
		router.before.add(close);
		return () => router.before.delete(close);
	});
	// Opening a tab where the user left it is no navigation.
	let tab = router.active.peek();
	$effect(() => {
		if (router.active.value === tab) return;
		tab = router.active.value;
		untrack(close);
	});
</script>

<native-drawer
	class="sveltynx-drawer"
	{open}
	can-drag={isFirst}
	shrinks={shrink}
	reveals={reveal}
	onmoved={(event) => (open = event.detail.open)}
>
	<native-screen class="sveltynx-drawer-page">{@render children()}</native-screen>
	<native-screen class="sveltynx-drawer-panel {className}">{@render drawer()}</native-screen>
</native-drawer>

<style>
	.sveltynx-drawer,
	.sveltynx-drawer-page {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
	}
	.sveltynx-drawer {
		/* What is around the page when it shrinks. */
		background-color: var(--drawer-backdrop, var(--sveltynx-backdrop));
	}
	/* With a `transform`, what has a `z-index` moves along. `Outlet.svelte` says more. */
	.sveltynx-drawer-page,
	.sveltynx-drawer-panel {
		transform: translateX(0);
	}
	.sveltynx-drawer-page {
		background-color: var(--screen-background, var(--sveltynx-background));
	}
	.sveltynx-drawer-panel {
		position: absolute;
		top: 0;
		left: 0;
		display: flex;
		flex-direction: column;
		width: var(--drawer-width, 80%);
		max-width: 360px;
		height: 100%;
		padding-top: var(--safe-top);
		padding-bottom: var(--safe-bottom);
		padding-left: var(--safe-left);
		overflow: hidden;
	}
</style>
