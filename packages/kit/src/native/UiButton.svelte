<script>
	import { device } from 'sveltynx/device';
	import MaterialButton from './MaterialButton.svelte';
	import MaterialOutlinedButton from './MaterialOutlinedButton.svelte';
	import MaterialTextButton from './MaterialTextButton.svelte';
	import SwiftButton from './SwiftButton.svelte';
	import { buttonStyle, disabled as off } from '../swift-ui-modifiers.js';

	let { children, label, variant = 'filled', disabled = false, onPress, modifiers, class: className = '', style = '' } = $props();

	const swift = { filled: 'borderedProminent', outlined: 'bordered', text: 'borderless' };
	const material = { filled: MaterialButton, outlined: MaterialOutlinedButton, text: MaterialTextButton };
	const Material = $derived(material[variant]);
</script>

{#if device.platform === 'ios'}
	<SwiftButton {label} {onPress} {children} modifiers={[buttonStyle(swift[variant]), off(disabled), modifiers]} />
{:else if device.platform === 'android'}
	<Material {label} {children} enabled={!disabled} onClick={onPress} class={className} {style} />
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
