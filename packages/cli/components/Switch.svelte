<script lang="ts">
	import { controls } from '@sveltynx/kit/components';
	import * as material from '@sveltynx/kit/material';
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import { disabled as disabledModifier, labelsHidden, tint } from '@sveltynx/kit/swift-ui/modifiers';
	import { theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Props {
		checked?: boolean;
		label?: string;
		/** Its name in a form, which gets `on` when it is checked. */
		name?: string;
		disabled?: boolean;
		onchange?: (checked: boolean) => void;
		/** `false` draws the switch here even where the platform has its own. */
		native?: boolean;
		class?: string;
	}

	let {
		checked = $bindable(false),
		label,
		name,
		disabled = false,
		onchange,
		native,
		class: className = ''
	}: Props = $props();

	const c = $derived(tokens[scheme.current]);
	// Android's own control, in the colors of theme.json. See @sveltynx/kit/material.
	const isMaterial = $derived(material.available && (native ?? controls.native));

	function toggle() {
		if (disabled) return;
		checked = !checked;
		onchange?.(checked);
	}
</script>

{#if swiftUI.available && (native ?? controls.native)}
	<view class={className}>
		<swiftUI.Host>
			<swiftUI.Toggle
				bind:isOn={checked}
				{label}
				onIsOnChange={onchange}
				modifiers={[tint(c.primary), disabledModifier(disabled), !label && labelsHidden()]}
			/>
		</swiftUI.Host>
		{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
	</view>
{:else if isMaterial}
	<view class="flex min-h-12 flex-row items-center justify-between gap-3 {className}">
		{#if label}<text class="flex-1 text-base text-foreground" aria-hidden="true" ontap={toggle}>{label}</text>{/if}
		<material.Switch
			bind:value={checked}
			enabled={!disabled}
			colors={{
				checkedThumbColor: c['primary-foreground'],
				checkedTrackColor: c.primary,
				uncheckedThumbColor: c['muted-foreground'],
				uncheckedTrackColor: c.input,
				uncheckedBorderColor: c['muted-foreground']
			}}
			aria-label={label}
			onCheckedChange={onchange}
		/>
		{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
	</view>
{:else}
<button
	type="button"
	role="switch"
	aria-checked={checked}
	aria-label={label}
	{disabled}
	class="flex min-h-12 flex-row items-center justify-between gap-3 {disabled
		? 'opacity-50'
		: ''} {className}"
	ontap={toggle}
>
	{#if label}<text class="flex-1 text-base text-foreground">{label}</text>{/if}
	<view class="h-8 w-14 rounded-full p-1 {checked ? 'bg-primary' : 'bg-input'}">
		<view
			class="h-6 w-6 rounded-full transition-transform duration-150 {checked
				? 'translate-x-6 bg-primary-foreground'
				: 'translate-x-0 bg-muted-foreground'}"
		></view>
	</view>
	{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
</button>
{/if}
