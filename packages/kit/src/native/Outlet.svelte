<script>
	import { getContext } from 'svelte';
	import { device } from 'sveltynx/device';
	import { pinToScreens } from './pinned.js';
	import Screen from './Screen.svelte';
	import { TAB } from './tab.js';

	let { router } = $props();
	pinToScreens();

	// Inside `<Tabs>` each tab has a stack of its own.
	const tab = getContext(TAB) ?? { name: '' };
	const isActive = $derived(router.active.value === tab.name);
</script>

<native-stack
	class="fill"
	active={isActive}
	desktop-inactive={isActive ? undefined : ''}
	catches-back={tab.back !== undefined}
	onback={(event) => tab.back?.(event?.detail?.swiped)}
	onpeek={(event) => tab.peek?.(event.detail.shows)}
>
	{#each router.stack(tab.name) as entry, index (entry.key)}
		<!-- The system's navigation bar is in one row with tabs at the top. Any other page starts below them. -->
		<native-screen
			class="fill screen"
			class:under={device.platform === 'desktop' && index < router.stack(tab.name).length - 1}
			desktop-inactive={index < router.stack(tab.name).length - 1 ? '' : undefined}
			style={tab.top && !entry.bars.value ? `--safe-top: ${device.safeArea.top + tab.top}px` : undefined}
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
	/* One screen slides over another, so it must not be see-through. Lynx draws what has a `z-index` in
	   the nearest element with layers of its own, which a `transform` makes. Without one that is the
	   whole app, and a button over a page would not slide with it. */
	.screen {
		background-color: var(--screen-background, var(--sveltynx-background));
		transform: translateX(0);
	}
	/* A desktop screen may be see-through to the window, so the screens under the top one hide. */
	.under {
		visibility: hidden;
	}
</style>
