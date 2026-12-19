<script>
	import { device } from 'sveltynx/device';
	import ComposeDropdownMenu from './ComposeDropdownMenu.svelte';
	import ComposeTextButton from './ComposeTextButton.svelte';
	import GlassPopup from './GlassPopup.svelte';
	import SwiftButton from './SwiftButton.svelte';
	import SwiftMenu from './SwiftMenu.svelte';
	import AppKitPopUpButton from './AppKitPopUpButton.svelte';
	import { hasAppKit } from './appkit-context.js';
	import WinUIDropDownButton from './WinUIDropDownButton.svelte';
	import { hasWinUI } from './winui-context.js';
	import DesktopPopUp from './DesktopPopUp.svelte';
	import { isDesktop } from './desktop.js';
	import { glass, isGlass } from './controls.svelte.js';

	// `items` are its rows: { label, onPress, systemImage, icon, destructive, disabled }. Its children
	// are what opens it, in place of a button that says `label`.
	let { children, items = [], label, systemImage, modifiers } = $props();
	const rows = $derived(
		items.map(({ label, icon, onPress, disabled, destructive }) => ({ label, name: icon, onClick: onPress, disabled, destructive }))
	);
	let at = $state();
</script>

{#if device.platform === 'ios'}
	<SwiftMenu label={children ?? label} {systemImage} {modifiers}>
		{#each items as item (item.label)}
			<SwiftButton
				label={item.label}
				systemImage={item.systemImage}
				role={item.destructive ? 'destructive' : undefined}
				onPress={item.onPress}
			/>
		{/each}
	</SwiftMenu>
{:else if hasAppKit('PopUpButton')}
	<!-- A pull-down NSPopUpButton: AppKit's menu button. -->
	<AppKitPopUpButton
		pullsDown
		label={label ?? ''}
		symbol={systemImage ?? ''}
		options={items.map((item, index) => ({ value: String(index), label: item.label, symbol: item.systemImage, disabled: item.disabled }))}
		onSelect={(index) => items[Number(index)]?.onPress?.()}
	/>
{:else if hasWinUI('DropDownButton')}
	<!-- WinUI's menu button: a DropDownButton with a MenuFlyout. -->
	<WinUIDropDownButton
		label={label ?? ''}
		items={items.map(({ label, onPress, disabled, destructive }) => ({ label, onPress, disabled, role: destructive ? 'destructive' : undefined }))}
	/>
{:else if isDesktop()}
	<DesktopPopUp
		pullsDown
		label={label ?? ''}
		{children}
		options={items.map((item, index) => ({ value: String(index), label: item.label, disabled: item.disabled }))}
		onSelect={(index) => items[Number(index)]?.onPress?.()}
	/>
{:else if isGlass()}
	<view
		role="button"
		aria-label={label}
		style="align-self: flex-start; min-height: 44px; display: flex; flex-direction: row; align-items: center"
		ontap={(event) => (at = { x: event.detail?.x ?? 40, y: event.detail?.y ?? 200 })}
	>
		{#if children}{@render children()}{:else}<text style="font-size: 17px; color: {glass().accent}">{label}</text>{/if}
	</view>
	{#if at}<GlassPopup {items} {at} onClose={() => (at = undefined)} />{/if}
{:else if device.platform === 'android'}
	<ComposeDropdownMenu items={rows}>
		{#if children}{@render children()}{:else}<ComposeTextButton {label} />{/if}
	</ComposeDropdownMenu>
{/if}
