<script>
	import Host from './SwiftHost.svelte';
	import Self from './SwiftNode.svelte';
	import { inHost, requireSwiftUI } from './swift-ui-context.js';

	// One SwiftUI view. The <Host> around it draws it: this element only describes it.
	let { kind, props, modifiers, children, onpress, onchange, oncommit, onselect, ondismiss } = $props();
	// svelte-ignore state_referenced_locally
	requireSwiftUI(kind);
	const hosted = inHost();
	const applied = $derived(modifiers?.flat(Infinity).filter(Boolean) ?? []);
	// Alone on a page, these are as wide as what they show. The others fill the width they are given.
	const HUGS = new Set([
		'Button', 'Text', 'Image', 'Label', 'Menu', 'Link', 'Gauge', 'Alert', 'ConfirmationDialog', 'BottomSheet',
		'Popover', 'ContextMenu'
	]);
</script>

{#if hosted}
	<native-swift-node
		flatten={false}
		{kind}
		props={{ ...props }}
		modifiers={applied}
		style="position: absolute; width: 0; height: 0"
		onpress={(event) => onpress?.(event)}
		onchange={(event) => onchange?.(event)}
		oncommit={(event) => oncommit?.(event)}
		onselect={(event) => onselect?.(event)}
		ondismiss={(event) => ondismiss?.(event)}
	>{@render children?.()}</native-swift-node>
{:else}
	<!-- No <Host> around it, so it gets one of its own. -->
	<Host matchContents={HUGS.has(kind)}>
		<Self {kind} {props} {modifiers} {children} {onpress} {onchange} {oncommit} {onselect} {ondismiss} />
	</Host>
{/if}
