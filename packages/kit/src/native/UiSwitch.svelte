<script>
	import { device } from 'sveltynx/device';
	import { isGlass, motion } from './controls.svelte.js';
	import ComposeSwitch from './ComposeSwitch.svelte';
	import SwiftToggle from './SwiftToggle.svelte';
	import AppKitSwitch from './AppKitSwitch.svelte';
	import { hasAppKit } from './appkit-context.js';
	import WinUIToggleSwitch from './WinUIToggleSwitch.svelte';
	import { hasWinUI } from './winui-context.js';
	import DesktopSwitch from './DesktopSwitch.svelte';
	import { isDesktop } from './desktop.js';
	import { disabled as off, labelsHidden } from '../swift-ui-modifiers.js';

	let { value = $bindable(false), onValueChange, label, disabled = false, modifiers, class: className = '' } = $props();

	let held = $state(false);

	function set(next) {
		value = next;
		onValueChange?.(next);
	}
</script>

{#if device.platform === 'ios'}
	<SwiftToggle {label} isOn={value} onIsOnChange={set} modifiers={[off(disabled), !label && labelsHidden(), modifiers]} />
{:else if device.platform === 'android' && !isGlass()}
	<ComposeSwitch checked={value} onCheckedChange={set} {label} enabled={!disabled} />
{:else if hasAppKit('Switch')}
	<!-- System Settings puts the words on the left and the switch on the trailing edge. -->
	<view class={className} style="display: flex; flex-direction: row; align-items: center; gap: 12px; min-height: 28px">
		{#if label}<text style="flex: 1; font-size: 13px">{label}</text>{/if}
		<AppKitSwitch {value} {label} {disabled} onChange={set} />
	</view>
{:else if hasWinUI('ToggleSwitch')}
	<!-- Windows Settings puts the words on the left and the switch on the trailing edge. -->
	<view class={className} style="display: flex; flex-direction: row; align-items: center; gap: 12px; min-height: 32px">
		{#if label}<text style="flex: 1; font-size: 14px">{label}</text>{/if}
		<WinUIToggleSwitch {value} {label} {disabled} onChange={set} />
	</view>
{:else if isDesktop()}
	<view class={className} style="display: flex; flex-direction: row; align-items: center; gap: 12px; min-height: var(--sx-control-height)">
		{#if label}<text style="flex: 1; font-size: var(--sx-font-size); color: var(--sx-text)">{label}</text>{/if}
		<DesktopSwitch {value} {label} {disabled} onChange={set} />
	</view>
{:else}
	<button
		type="button"
		role="switch"
		aria-checked={value}
		aria-label={label}
		{disabled}
		class={className}
		style="display: flex; flex-direction: row; align-self: stretch; align-items: center; gap: 12px; min-height: 44px; {disabled ? 'opacity: 0.5' : ''}"
		ontouchstart={() => (held = !disabled)}
		ontouchend={() => (held = false)}
		ontouchcancel={() => (held = false)}
		ontap={() => set(!value)}
	>
		{#if label}<text style="flex: 1; font-size: 16px">{label}</text>{/if}
		<!-- The thumb is a drop: wider while it is held, and it springs to the other side. -->
		<view style="width: 52px; height: 32px; border-radius: 16px; padding: 3px; background-color: {value ? '#34c759' : '#8e8e93'}; transition: background-color 0.25s ease-out">
			<view
				style="width: {held ? 32 : 26}px; height: 26px; border-radius: 13px; background-color: #ffffff; transform: translateX({value ? (held ? 14 : 20) : 0}px) scale({held ? 1.06 : 1}); transition: transform 0.45s {motion.spring}, width 0.2s {motion.out}"
			></view>
		</view>
	</button>
{/if}
