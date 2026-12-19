<script>
	import { device } from 'sveltynx/device';
	import ComposeExposedDropdownMenuBox from './ComposeExposedDropdownMenuBox.svelte';
	import ComposeSegmentedButton from './ComposeSegmentedButton.svelte';
	import ComposeSingleChoiceSegmentedButtonRow from './ComposeSingleChoiceSegmentedButtonRow.svelte';
	import SwiftPicker from './SwiftPicker.svelte';
	import AppKitPopUpButton from './AppKitPopUpButton.svelte';
	import AppKitSegmentedControl from './AppKitSegmentedControl.svelte';
	import { hasAppKit } from './appkit-context.js';
	import WinUIComboBox from './WinUIComboBox.svelte';
	import WinUISelectorBar from './WinUISelectorBar.svelte';
	import { hasWinUI } from './winui-context.js';
	import DesktopPopUp from './DesktopPopUp.svelte';
	import DesktopSegmented from './DesktopSegmented.svelte';
	import { isDesktop } from './desktop.js';
	import { fillMaxWidth } from '../jetpack-compose-modifiers.js';
	import { disabled as off } from '../swift-ui-modifiers.js';

	// `options` are { value, label }. `segmented` shows them all, `menu` opens a list of them.
	let { options = [], value = $bindable(), onValueChange, label, variant = 'segmented', disabled = false, modifiers } = $props();

	function set(next) {
		value = next;
		onValueChange?.(next);
	}
</script>

{#if device.platform === 'ios'}
	<SwiftPicker {options} {label} selection={value} onSelectionChange={set} pickerStyle={variant} modifiers={[off(disabled), modifiers]} />
{:else if variant === 'menu' && hasAppKit('PopUpButton')}
	<AppKitPopUpButton {options} {value} {label} {disabled} onChange={set} />
{:else if hasAppKit('SegmentedControl')}
	<AppKitSegmentedControl {options} {value} {label} {disabled} onChange={set} />
{:else if variant === 'menu' && hasWinUI('ComboBox')}
	<WinUIComboBox {options} {value} {label} {disabled} onChange={set} />
{:else if hasWinUI('SelectorBar')}
	<WinUISelectorBar {options} {value} {label} {disabled} onChange={set} />
{:else if variant === 'menu' && isDesktop()}
	<DesktopPopUp {options} {value} {label} {disabled} onChange={set} />
{:else if isDesktop()}
	<DesktopSegmented {options} {value} {label} {disabled} onChange={set} />
{:else if device.platform === 'android'}
	{#if variant === 'menu'}
		<ComposeExposedDropdownMenuBox {options} {label} {value} enabled={!disabled} onValueChange={set} />
	{:else}
		<ComposeSingleChoiceSegmentedButtonRow modifiers={[fillMaxWidth()]}>
			{#each options as option (option.value)}
				<ComposeSegmentedButton
					label={option.label ?? option.value}
					selected={option.value === value}
					enabled={!disabled}
					onClick={() => set(option.value)}
				/>
			{/each}
		</ComposeSingleChoiceSegmentedButtonRow>
	{/if}
{/if}
