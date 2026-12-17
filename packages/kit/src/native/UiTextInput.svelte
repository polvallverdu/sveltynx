<script>
	import { device } from 'sveltynx/device';
	import SwiftTextField from './SwiftTextField.svelte';

	let { value = $bindable(''), placeholder, onChangeText, onSubmitEditing, modifiers, class: className = '', style = '' } = $props();

	function set(next) {
		value = next;
		onChangeText?.(next);
	}
</script>

{#if device.platform === 'ios'}
	<SwiftTextField text={value} {placeholder} onTextChange={set} onSubmit={() => onSubmitEditing?.(value)} {modifiers} />
{:else}
	<input
		{value}
		{placeholder}
		class={className}
		style="height: 48px; font-size: 16px; {style}"
		oninput={(event) => set(event.detail?.value ?? event.currentTarget.value)}
		onconfirm={() => onSubmitEditing?.(value)}
	/>
{/if}
