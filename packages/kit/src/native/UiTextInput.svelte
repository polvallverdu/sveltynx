<script>
	import { device } from 'sveltynx/device';
	import { isGlass } from './controls.svelte.js';
	import ComposeTextField from './ComposeOutlinedTextField.svelte';
	import { fillMaxWidth } from '../jetpack-compose-modifiers.js';
	import SwiftTextField from './SwiftTextField.svelte';
	import AppKitTextField from './AppKitTextField.svelte';
	import { hasAppKit } from './appkit-context.js';
	import WinUITextBox from './WinUITextBox.svelte';
	import { hasWinUI } from './winui-context.js';
	import DesktopTextField from './DesktopTextField.svelte';
	import { isDesktop } from './desktop.js';

	let { value = $bindable(''), placeholder, 'aria-label': ariaLabel, onChangeText, onSubmitEditing, modifiers, class: className = '', style = '' } = $props();

	function set(next) {
		value = next;
		onChangeText?.(next);
	}
</script>

{#if device.platform === 'ios'}
	<SwiftTextField text={value} {placeholder} onTextChange={set} onSubmit={() => onSubmitEditing?.(value)} {modifiers} />
{:else if device.platform === 'android' && !isGlass()}
	<ComposeTextField {value} {placeholder} onValueChange={set} onSubmit={() => onSubmitEditing?.(value)} modifiers={[fillMaxWidth()]} />
{:else if hasAppKit('TextField')}
	<AppKitTextField {value} {placeholder} aria-label={ariaLabel} onChange={set} onSubmit={() => onSubmitEditing?.(value)} class={className} {style} />
{:else if hasWinUI('TextBox')}
	<WinUITextBox {value} {placeholder} aria-label={ariaLabel} onChange={set} onSubmit={() => onSubmitEditing?.(value)} class={className} {style} />
{:else if isDesktop()}
	<DesktopTextField {value} {placeholder} aria-label={ariaLabel} onChange={set} onSubmit={() => onSubmitEditing?.(value)} class={className} {style} />
{:else}
	<input
		{value}
		{placeholder}
		aria-label={ariaLabel}
		class={className}
		style="height: 48px; font-size: 16px; {style}"
		oninput={(event) => set(event.detail?.value ?? event.currentTarget.value)}
		onconfirm={() => onSubmitEditing?.(value)}
	/>
{/if}
