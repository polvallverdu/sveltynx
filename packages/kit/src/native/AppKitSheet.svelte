<script>
	import { available } from './appkit-context.js';
	import { macColors } from './appkit-palette.svelte.js';

	// A sheet that drops from the top of the window's content, as NSWindow's sheets do. The page draws
	// it, so it can hold any view, and AppKit's controls in the page under it are hidden meanwhile.
	let { children, presented = $bindable(false), onDismiss, width = 460, class: className = '', style = '' } = $props();
	if (!available) throw new Error('Sheet from @sveltynx/kit/app-kit needs the macOS desktop host.');
	const colors = $derived(macColors());

	function dismiss() {
		presented = false;
		onDismiss?.();
	}
</script>

{#if presented}
	<view
		desktop-modal
		style="position: fixed; left: 0; top: 0; right: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; background-color: rgba(0, 0, 0, 0.12); z-index: 1000"
	>
		<view
			class={className}
			oncatchtap={() => {}}
			style="width: {width}px; max-width: 92%; display: flex; flex-direction: column; gap: 12px; padding: 20px; background-color: {colors.sheet}; border-radius: 0 0 12px 12px; border: 0.5px solid {colors.groupBorder}; box-shadow: 0 10px 30px {colors.shadow}; {style}"
		>
			{@render children?.()}
		</view>
	</view>
{/if}
