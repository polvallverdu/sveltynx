<script>
	import { device } from 'sveltynx/device';
	import AppKitDisclosure from './AppKitDisclosure.svelte';
	import { hasAppKit } from './appkit-context.js';
	import WinUIExpander from './WinUIExpander.svelte';
	import { hasWinUI } from './winui-context.js';
	import DesktopDisclosure from './DesktopDisclosure.svelte';
	import { isDesktop } from './desktop.js';
	import ComposeColumn from './ComposeColumn.svelte';
	import ComposeHost from './ComposeHost.svelte';
	import ComposeIcon from './ComposeIcon.svelte';
	import ComposeListItem from './ComposeListItem.svelte';
	import SwiftDisclosureGroup from './SwiftDisclosureGroup.svelte';
	import { inHost } from './compose-context.js';
	import { fillMaxWidth } from '../jetpack-compose-modifiers.js';

	let { children, label, isExpanded = $bindable(false), onIsExpandedChange, modifiers } = $props();
	const hosted = device.platform === 'android' && inHost();

	function set(next) {
		isExpanded = next;
		onIsExpandedChange?.(next);
	}
</script>

{#snippet material()}
	<ComposeColumn modifiers={[fillMaxWidth()]}>
		<ComposeListItem headline={label} onClick={() => set(!isExpanded)}>
			<ComposeIcon placement="trailing" name={isExpanded ? 'keyboardArrowUp' : 'keyboardArrowDown'} />
		</ComposeListItem>
		{#if isExpanded}{@render children?.()}{/if}
	</ComposeColumn>
{/snippet}

{#if device.platform === 'ios'}
	<SwiftDisclosureGroup {label} {isExpanded} onIsExpandedChange={set} {modifiers}>
		{@render children?.()}
	</SwiftDisclosureGroup>
{:else if hosted}
	{@render material()}
{:else if device.platform === 'android'}
	<ComposeHost>{@render material()}</ComposeHost>
{:else if hasAppKit('Disclosure')}
	<AppKitDisclosure {label} expanded={isExpanded} onChange={set}>{@render children?.()}</AppKitDisclosure>
{:else if hasWinUI('Expander')}
	<WinUIExpander {label} expanded={isExpanded} onChange={set}>{@render children?.()}</WinUIExpander>
{:else if isDesktop()}
	<DesktopDisclosure {label} expanded={isExpanded} onChange={set}>{@render children?.()}</DesktopDisclosure>
{/if}
