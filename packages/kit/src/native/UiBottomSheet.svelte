<script>
	import { device } from 'sveltynx/device';
	import AppKitSheet from './AppKitSheet.svelte';
	import { available as appKit } from './appkit-context.js';
	import ComposeModalBottomSheet from './ComposeModalBottomSheet.svelte';
	import SwiftBottomSheet from './SwiftBottomSheet.svelte';

	// What is in it are views of this set, such as a `Column` of `Text` and `Button`.
	let { children, isPresented = $bindable(false), onDismiss, detents = ['medium', 'large'], modifiers } = $props();
</script>

{#if device.platform === 'ios'}
	<SwiftBottomSheet bind:isPresented {onDismiss} {detents} showDragIndicator {modifiers}>
		{@render children?.()}
	</SwiftBottomSheet>
{:else if device.platform === 'android'}
	<ComposeModalBottomSheet
		bind:visible={isPresented}
		onDismissRequest={onDismiss}
		skipPartiallyExpanded={!detents.includes('medium')}
	>
		{@render children?.()}
	</ComposeModalBottomSheet>
{:else if appKit}
	<!-- On the Mac a sheet drops from the top of the window. -->
	<AppKitSheet bind:presented={isPresented} {onDismiss}>{@render children?.()}</AppKitSheet>
{/if}
