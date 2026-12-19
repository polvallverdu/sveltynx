<script>
	import { device } from 'sveltynx/device';
	import ComposeButton from './ComposeButton.svelte';
	import ComposeOutlinedButton from './ComposeOutlinedButton.svelte';
	import ComposeTextButton from './ComposeTextButton.svelte';
	import GlassButton from './GlassButton.svelte';
	import SwiftButton from './SwiftButton.svelte';
	import AppKitButton from './AppKitButton.svelte';
	import { hasAppKit } from './appkit-context.js';
	import WinUIButton from './WinUIButton.svelte';
	import { hasWinUI } from './winui-context.js';
	import DesktopButton from './DesktopButton.svelte';
	import { isDesktop } from './desktop.js';
	import { isGlass } from './controls.svelte.js';
	import { buttonStyle, disabled as off } from '../swift-ui-modifiers.js';

	let { children, label, variant = 'filled', disabled = false, onPress, modifiers, class: className = '', style = '' } = $props();

	const appKitBezel = { filled: 'prominent', outlined: 'push', text: 'borderless' };
	const swift = { filled: 'borderedProminent', outlined: 'bordered', text: 'borderless' };
	const material = { filled: ComposeButton, outlined: ComposeOutlinedButton, text: ComposeTextButton };
	const Material = $derived(material[variant]);
</script>

{#if device.platform === 'ios'}
	<SwiftButton {label} {onPress} {children} modifiers={[buttonStyle(swift[variant]), off(disabled), modifiers]} />
{:else if isGlass()}
	<GlassButton {label} {variant} {disabled} {onPress} {children} class={className} {style} />
{:else if device.platform === 'android'}
	<Material {label} {children} enabled={!disabled} onClick={onPress} />
{:else if !children && hasAppKit('Button')}
	<AppKitButton {label} {disabled} bezel={appKitBezel[variant]} {onPress} class={className} {style} />
{:else if !children && hasWinUI('Button')}
	<WinUIButton {label} {disabled} variant={{ filled: 'accent', outlined: 'default', text: 'subtle' }[variant]} {onPress} class={className} {style} />
{:else if isDesktop()}
	<DesktopButton {label} {variant} {disabled} {onPress} {children} class={className} {style} />
{:else}
	<button
		type="button"
		{disabled}
		class={className}
		style="display: flex; flex-direction: row; align-items: center; justify-content: center; height: 44px; padding: 0 16px; border-radius: 22px; {variant === 'filled' ? 'background-color: #007aff;' : variant === 'outlined' ? 'border: 1px solid #8e8e93;' : ''} {disabled ? 'opacity: 0.5;' : ''} {style}"
		ontap={() => onPress?.()}
	>
		{#if children}{@render children()}{:else}
			<text style="font-size: 16px; font-weight: 500; color: {variant === 'filled' ? '#ffffff' : '#007aff'}">{label}</text>
		{/if}
	</button>
{/if}
