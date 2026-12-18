<script>
	import { available } from './appkit-context.js';
	import { macColors } from './appkit-palette.svelte.js';

	// A popover under what it points at, which a click elsewhere closes, as NSPopover's transient
	// behavior. The page draws it, so `content` can hold any view. While it shows, AppKit's controls in
	// the page outside it, except what it points at, are hidden, as they would draw over it.
	let { children, content, presented = $bindable(false), onDismiss, width = 260, class: className = '', style = '' } = $props();
	if (!available) throw new Error('Popover from @sveltynx/kit/app-kit needs the macOS desktop host.');
	const colors = $derived(macColors());
	let anchor = $state();
	let at = $state();

	// Where what it points at is in the page, measured each time it opens.
	$effect(() => {
		if (!presented || !anchor) {
			at = undefined;
			return;
		}
		anchor.invoke('boundingClientRect').then(
			(rect) => (at = rect),
			() => (at = { left: 0, top: 0, width: 0, height: 0 })
		);
	});

	function dismiss() {
		presented = false;
		onDismiss?.();
	}
</script>

<view bind:this={anchor} desktop-modal-keep={presented ? '' : undefined} style="display: flex; flex-direction: column; align-items: flex-start">
	{@render children?.()}
</view>
{#if presented && at}
	<view
		desktop-modal
		style="position: fixed; left: 0; top: 0; right: 0; bottom: 0; z-index: 1000; display: flex; flex-direction: column; align-items: flex-start"
		ontap={dismiss}
	>
		<view
			class={className}
			oncatchtap={() => {}}
			style="margin-top: {at.top + at.height + 6}px; margin-left: {Math.max(8, at.left)}px; width: {width}px; display: flex; flex-direction: column; gap: 10px; padding: 14px; background-color: {colors.sheet}; border-radius: 10px; border: 0.5px solid {colors.groupBorder}; box-shadow: 0 6px 20px {colors.shadow}; {style}"
		>
			{@render content?.()}
		</view>
	</view>
{/if}
