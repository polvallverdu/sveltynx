<script>
	import { device } from 'sveltynx/device';
	import { isGlass } from './controls.svelte.js';
	import ComposeTextField from './ComposeOutlinedTextField.svelte';
	import { fillMaxWidth } from '../jetpack-compose-modifiers.js';
	import SwiftTextField from './SwiftTextField.svelte';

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
{:else if device.hasDesktopElement('sveltynx-desktop-text-field')}
	<sveltynx-desktop-text-field
		{value}
		{placeholder}
		label={ariaLabel}
		class={className}
		style="height: 30px; {style}"
		oninput={(event) => set(event.detail.value)}
		onconfirm={() => onSubmitEditing?.(value)}
	/>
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
