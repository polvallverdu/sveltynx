<script>
	import { available } from './winui-context.js';
	import { fluentColors } from './winui-palette.svelte.js';

	// A Flyout under what it points at, which a click elsewhere closes. The page draws it, so `content`
	// can hold any view; WinUI's controls in the page outside it, except what it points at, are hidden
	// while it shows, as they would draw over it.
	let { children, content, presented = $bindable(false), onDismiss, width = 280, class: className = '', style = '' } = $props();
	if (!available) throw new Error('Flyout from @sveltynx/kit/win-ui needs the Windows desktop host.');
	const colors = $derived(fluentColors());
	let anchor = $state();
	let at = $state();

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
			style="margin-top: {at.top + at.height + 4}px; margin-left: {Math.max(8, at.left)}px; width: {width}px; display: flex; flex-direction: column; gap: 12px; padding: 16px; background-color: {colors.flyout}; border-radius: 8px; border: 1px solid {colors.flyoutBorder}; box-shadow: 0 8px 16px {colors.shadow}; {style}"
		>
			{@render content?.()}
		</view>
	</view>
{/if}
