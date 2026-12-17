<script>
	import { onDestroy } from 'svelte';
	import { device } from 'sveltynx/device';
	import { getRouter } from './router.js';
	import Tab from './Tab.svelte';

	let { items, icon, children, class: className = '' } = $props();

	const router = getRouter();
	// svelte-ignore state_referenced_locally
	const tabs = items.map(({ href }) => href);
	onDestroy(router.addTabs(tabs));
	// As in most Android apps, going back from another tab leads to the first one.
	const back = () => router.openTab(tabs[0]);
</script>

<view class="sveltynx-tabs">
	<view class="sveltynx-tab-screens">
		{#each tabs as name (name)}
			<view class="sveltynx-tab-screen" class:sveltynx-tab-hidden={router.active.value !== name}>
				<Tab {name} back={name === tabs[0] ? undefined : back}>{@render children()}</Tab>
			</view>
		{/each}
	</view>
	<!-- The keyboard takes its place. -->
	{#if !device.keyboard}
		<view class="sveltynx-tab-bar {className}" role="tablist">
			{#each items as item (item.href)}
				{@const active = router.active.value === item.href}
				<view
					class="sveltynx-tab"
					role="tab"
					aria-label={item.label}
					aria-selected={active}
					ontap={() => router.openTab(item.href)}
				>
					{@render icon?.(item, active)}
					<text class="sveltynx-tab-label" class:sveltynx-tab-active={active}>{item.label}</text>
				</view>
			{/each}
		</view>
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
	.sveltynx-tab-bar {
		display: flex;
		flex-direction: row;
		padding-bottom: var(--safe-bottom);
		background-color: var(--tab-bar-background, var(--screen-background, var(--sveltynx-background)));
		border-top: 1px solid var(--tab-bar-border, #80808040);
	}
	.sveltynx-tab {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		height: 60px;
	}
	.sveltynx-tab-label {
		margin-top: 2px;
		font-size: 12px;
		color: var(--tab-color, #808080);
	}
	.sveltynx-tab-active {
		color: var(--tab-active-color, #ff3e00);
	}
</style>
