<script>
	import { getContext } from 'svelte';
	import { device } from 'sveltynx/device';
	import Screen from './Screen.svelte';
	import { TAB } from './tab.js';

	let { router } = $props();

	// Inside `<Tabs>` each tab has a stack of its own.
	const tab = getContext(TAB) ?? { name: '' };
	const isActive = $derived(router.active.value === tab.name);
</script>

<native-stack
	class="fill"
	active={isActive}
	desktop-inactive={isActive ? undefined : ''}
	catches-back={tab.back !== undefined}
	onback={() => tab.back?.()}
>
	{#each router.stack(tab.name) as entry, index (entry.key)}
		<native-screen
			class="fill screen"
			class:under={device.platform === 'desktop' && index < router.stack(tab.name).length - 1}
			desktop-inactive={index < router.stack(tab.name).length - 1 ? '' : undefined}
			onpopped={() => router.back(entry)}
		>
			<Screen {router} {entry} />
		</native-screen>
	{/each}
</native-stack>

<style>
	.fill {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
	}
	/* One screen slides over another, so it must not be see-through. */
	.screen {
		background-color: var(--screen-background, var(--sveltynx-background));
	}
	/* A desktop screen may be see-through to the window, so the screens under the top one hide. */
	.under {
		visibility: hidden;
	}
</style>
