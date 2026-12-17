<script>
	import { setContext } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { DRAWER } from '../drawer.js';
	import BackHandler from './BackHandler.svelte';

	// The page does not shrink here: the browser scrolls it, and the tab bar is fixed to the window.
	let { open = $bindable(false), shrink, drawer, children, class: className = '' } = $props();

	setContext(DRAWER, {
		get open() {
			return open;
		},
		set open(value) {
			open = value;
		}
	});
	const close = () => {
		open = false;
	};
	beforeNavigate(close);

	let panel = $state();
	let drag = $state();

	const ondown = (event) => {
		if (event.pointerType === 'mouse') return;
		drag = { id: event.pointerId, start: event.clientX, moved: 0, at: event.timeStamp };
	};
	const onmove = (event) => {
		if (event.pointerId === drag?.id) drag.moved = Math.min(event.clientX - drag.start, 0);
	};
	const onup = (event) => {
		if (event.pointerId !== drag?.id) return;
		const speed = drag.moved / Math.max(event.timeStamp - drag.at, 1);
		if (event.type === 'pointerup' && (speed < -0.4 || drag.moved < -panel.offsetWidth / 2)) close();
		drag = undefined;
	};
</script>

<svelte:window onpointermove={onmove} onpointerup={onup} onpointercancel={onup} />
<svelte:document {@attach () => {
	if (!open) return;
	const { style } = document.documentElement;
	style.overflow = 'hidden';
	return () => (style.overflow = '');
}} />

<div class="sveltynx-drawer-page" inert={open}>{@render children()}</div>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="sveltynx-drawer-dim" class:sveltynx-drawer-open={open} onclick={close} onpointerdown={ondown}></div>
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={panel}
	class="sveltynx-drawer-panel {className}"
	class:sveltynx-drawer-open={open}
	class:sveltynx-drawer-drag={drag?.moved}
	style:transform={drag?.moved ? `translateX(${drag.moved}px)` : undefined}
	inert={!open}
	onpointerdown={ondown}
>
	{#if open}<BackHandler onback={close} />{/if}
	{@render drawer()}
</div>

<style>
	.sveltynx-drawer-page {
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}
	.sveltynx-drawer-page > :global(:only-child) {
		flex-grow: 1;
	}
	.sveltynx-drawer-dim,
	.sveltynx-drawer-panel {
		position: fixed;
		top: 0;
		bottom: 0;
		left: 0;
		z-index: 40;
		visibility: hidden;
		touch-action: pan-y;
		transition:
			transform 300ms cubic-bezier(0.05, 0.7, 0.1, 1),
			opacity 300ms,
			visibility 300ms;
	}
	.sveltynx-drawer-dim {
		right: 0;
		background-color: rgba(0, 0, 0, 0.4);
		opacity: 0;
	}
	.sveltynx-drawer-panel {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: var(--drawer-width, 80%);
		max-width: 360px;
		padding-top: var(--safe-top);
		padding-bottom: var(--safe-bottom);
		padding-left: var(--safe-left);
		border-radius: 0 16px 16px 0;
		overflow: hidden auto;
		background-color: var(--drawer-background, var(--screen-background, var(--sveltynx-background)));
		transform: translateX(-100%);
	}
	.sveltynx-drawer-open {
		visibility: visible;
		opacity: 1;
		transform: none;
	}
	.sveltynx-drawer-drag {
		transition: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.sveltynx-drawer-dim,
		.sveltynx-drawer-panel {
			transition: none;
		}
	}
</style>
