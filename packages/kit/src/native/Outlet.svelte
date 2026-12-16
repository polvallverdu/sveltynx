<script>
	import { getContext } from 'svelte';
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
	catches-back={tab.back !== undefined}
	onback={() => tab.back?.()}
>
	{#each router.stack(tab.name) as entry (entry.key)}
		<native-screen class="fill screen" onpopped={() => router.back(entry)}>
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
</style>
