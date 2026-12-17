<script>
	import { device } from 'sveltynx/device';
	import MaterialSwitch from './MaterialSwitch.svelte';
	import MaterialText from './MaterialText.svelte';
	import SwiftToggle from './SwiftToggle.svelte';
	import { disabled as off, labelsHidden } from '../swift-ui-modifiers.js';

	let { value = $bindable(false), onValueChange, label, disabled = false, modifiers, class: className = '' } = $props();

	function set(next) {
		value = next;
		onValueChange?.(next);
	}
</script>

{#if device.platform === 'ios'}
	<SwiftToggle {label} isOn={value} onIsOnChange={set} modifiers={[off(disabled), !label && labelsHidden(), modifiers]} />
{:else if device.platform === 'android'}
	<view class={className} style="display: flex; flex-direction: row; align-items: center; gap: 12px; min-height: 48px">
		{#if label}<MaterialText style="flex: 1; font-size: 16px">{label}</MaterialText>{/if}
		<MaterialSwitch {value} enabled={!disabled} aria-label={label} onCheckedChange={set} />
	</view>
{:else}
	<button
		type="button"
		role="switch"
		aria-checked={value}
		aria-label={label}
		{disabled}
		class={className}
		style="display: flex; flex-direction: row; align-items: center; gap: 12px; min-height: 44px; {disabled ? 'opacity: 0.5' : ''}"
		ontap={() => set(!value)}
	>
		{#if label}<text style="flex: 1; font-size: 16px">{label}</text>{/if}
			<view style="width: 52px; height: 32px; border-radius: 16px; padding: 3px; background-color: {value ? '#34c759' : '#8e8e93'}">
				<view style="width: 26px; height: 26px; border-radius: 13px; background-color: #ffffff; margin-left: {value ? 20 : 0}px"></view>
			</view>
	</button>
{/if}
