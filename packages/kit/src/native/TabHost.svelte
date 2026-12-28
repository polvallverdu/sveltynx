<script>
	import { onDestroy, tick } from 'svelte';
	import { device } from 'sveltynx/device';
	import { startProps } from 'sveltynx/internal/shell';
	import { getRouter } from './router.js';
	import { COVERS } from './GlassTabBar.svelte';
	import Tab from './Tab.svelte';
	import { fadeWith } from './transitions.js';

	// `side` lets the bar be at the side of a wide window, where the `bar` gets `rail`. `system` is what
	// the system's own bar takes, which is there instead of `bar` where the system places it too.
	// `floats` lets the pages go on under the bar, which `--safe-bottom` keeps their ends clear of.
	let { items, bar, children, side = false, system, floats = false } = $props();

	const isPlaced = $derived(system && startProps().hasSystemTabs);
	/** What that bar covers. */
	let covered = $state({ top: 0, bottom: 0 });

	// Where Material's adaptive scaffold has its rail: from 600 wide, unless the window is low, such as
	// that of a phone on its side.
	const rail = $derived(
		side && device.platform === 'android' && device.window.width >= 600 && device.window.height >= 480
	);

	/** What a bar that floats covers of the pages. */
	const covers = $derived(floats && !rail && !device.keyboard ? device.safeArea.bottom + COVERS : 0);

	const router = getRouter();
	// svelte-ignore state_referenced_locally
	const tabs = items.map(({ href }) => href);
	onDestroy(router.addTabs(tabs));
	// As in most Android apps, going back from another tab leads to the first one.
	const back = (swiped) => {
		isPeeking = false;
		// The first tab shows already, so there is nothing to fade.
		if (swiped) shown = tabs[0];
		router.openTab(tabs[0]);
	};
	// While the user drags back on Android, the first tab shows behind the page. It comes first in the
	// tree, so it is under the others.
	let isPeeking = $state(false);
	const peek = (shows) => (isPeeking = shows && router.stack(tabs[0]).length > 0);
	const isHidden = (name) => router.active.value !== name && !(isPeeking && name === tabs[0]);
	// Android's tabs fade into each other. An iPhone's change at once.
	let shown = router.active.peek();
	$effect.pre(() => {
		if (router.active.value === shown) return;
		shown = router.active.value;
		if (device.platform === 'android') fadeWith(tick());
	});
	// A tab is a link on the website. Here the router opens it.
	const open = (event, href) => {
		event?.preventDefault?.();
		router.openTab(href);
	};
</script>

{#if isPlaced}
	<!-- The bar is at the top of a wide window and at the bottom of a narrow one, and UIKit moves it. -->
	<native-tabs
		flatten={false}
		class="sveltynx-tabs"
		options={{ ...system, active: router.active.value }}
		onselect={(event) => router.openTab(event.detail.href)}
		onmeasure={(event) => (covered = event.detail)}
	>
		{#each tabs as name (name)}
			{@const bottom = device.keyboard ? 0 : covered.bottom}
			<native-screen class="sveltynx-tab-screen">
				<view class="sveltynx-tab-placed" style="bottom: {bottom}px{covered.bottom ? '; --safe-bottom: 0px' : ''}">
					<Tab {name} back={name === tabs[0] ? undefined : back} top={covered.top}>{@render children()}</Tab>
				</view>
			</native-screen>
		{/each}
	</native-tabs>
{:else}
	<view class="sveltynx-tabs" class:sveltynx-tabs-side={rail}>
		<!-- The menu of a TV opens over the screens, so they keep clear of it only while it is closed. -->
		<view
			class="sveltynx-tab-screens"
			style={covers
				? `--safe-bottom: ${covers}px`
				: rail && device.isTV
					? `margin-left: ${80 + device.safeArea.left}px`
					: undefined}
		>
			{#each tabs as name (name)}
				<view
					class="sveltynx-tab-screen"
					class:sveltynx-tab-hidden={isHidden(name)}
					desktop-inactive={router.active.value !== name ? '' : undefined}
				>
					<Tab {name} back={name === tabs[0] ? undefined : back} {peek} {covers}>{@render children()}</Tab>
				</view>
			{/each}
		</view>
		<!-- The keyboard takes its place. -->
		{#if device.platform === 'android'}
			<!-- `Keyboard.kt` looks for it, to let the keyboard come up over it. One at the side stays. -->
			<view
				id={rail ? undefined : 'sveltynx-tab-bar'}
				flatten={false}
				style={device.keyboard && !rail
					? 'height: 0; overflow: hidden; visibility: hidden'
					: floats && !rail
						? 'position: absolute; left: 0; right: 0; bottom: 0; z-index: 30'
						: rail && device.isTV
							? 'position: absolute; left: 0; top: 0; bottom: 0; z-index: 30'
							: undefined}
			>
				{@render bar({ items, active: router.active.value, open, rail })}
			</view>
		{:else if !device.keyboard}
			{@render bar({ items, active: router.active.value, open })}
		{/if}
	</view>
{/if}

<style>
	.sveltynx-tabs {
		/* For what covers the bar too, such as a sheet. */
		--screen-bottom: var(--safe-bottom);
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		display: flex;
		flex-direction: column;
	}
	.sveltynx-tab-screens {
		position: relative;
		flex: 1;
		/* The bar is between the screens and the edge. */
		--safe-bottom: 0px;
	}
	/* The element of the bar comes last, so that the screens stay as they are when it moves. */
	.sveltynx-tabs-side {
		flex-direction: row-reverse;
	}
	.sveltynx-tabs-side .sveltynx-tab-screens {
		--safe-bottom: var(--screen-bottom);
		--safe-left: 0px;
	}
	.sveltynx-tab-screen {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
	}
	.sveltynx-tab-placed {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		left: 0;
	}
	.sveltynx-tab-hidden {
		visibility: hidden;
	}
</style>
