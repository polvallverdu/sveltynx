<script>
	import { onDestroy } from 'svelte';
	import { device } from 'sveltynx/device';
	import { getRouter } from './router.js';
	import Tab from './Tab.svelte';

	// `side` lets the bar be at the side of a wide window, where the `bar` gets `rail`.
	let { items, bar, children, side = false } = $props();

	// Where Material's adaptive scaffold has its rail: from 600 wide, unless the window is low, such as
	// that of a phone on its side.
	const rail = $derived(
		side && device.platform === 'android' && device.window.width >= 600 && device.window.height >= 480
	);

	const router = getRouter();
	// svelte-ignore state_referenced_locally
	const tabs = items.map(({ href }) => href);
	onDestroy(router.addTabs(tabs));
	// As in most Android apps, going back from another tab leads to the first one.
	const back = () => router.openTab(tabs[0]);
	// A tab is a link on the website. Here the router opens it.
	const open = (event, href) => {
		event?.preventDefault?.();
		router.openTab(href);
	};
</script>

<view class="sveltynx-tabs" class:sveltynx-tabs-side={rail}>
	<view class="sveltynx-tab-screens">
		{#each tabs as name (name)}
			<view
				class="sveltynx-tab-screen"
				class:sveltynx-tab-hidden={router.active.value !== name}
				desktop-inactive={router.active.value !== name ? '' : undefined}
			>
				<Tab {name} back={name === tabs[0] ? undefined : back}>{@render children()}</Tab>
			</view>
		{/each}
	</view>
	<!-- The keyboard takes its place. -->
	{#if device.platform === 'android'}
		<!-- `Keyboard.kt` looks for it, to let the keyboard come up over it. One at the side stays. -->
		<view
			id={rail ? undefined : 'sveltynx-tab-bar'}
			flatten={false}
			style={device.keyboard && !rail ? 'height: 0; overflow: hidden; visibility: hidden' : undefined}
		>
			{@render bar({ items, active: router.active.value, open, rail })}
		</view>
	{:else if !device.keyboard}
		{@render bar({ items, active: router.active.value, open })}
	{/if}
</view>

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
	.sveltynx-tab-hidden {
		visibility: hidden;
	}
</style>
