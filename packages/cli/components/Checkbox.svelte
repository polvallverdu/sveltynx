<script lang="ts">
	import { controls } from '@sveltynx/kit/components';
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import { buttonStyle, disabled as disabledModifier, foregroundStyle, frame, toggleStyle } from '@sveltynx/kit/swift-ui/modifiers';
	import { theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Props {
		checked?: boolean;
		label?: string;
		/** Its name in a form, which gets `on` when it is checked. */
		name?: string;
		disabled?: boolean;
		onchange?: (checked: boolean) => void;
		/** `false` draws the checkbox here even where the platform has its own. */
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
	// Android's own, from Jetpack Compose, in the colors of theme.json.
	// Material's roles, in the colors of theme.json.
	const roles = $derived({
		primary: c.primary,
		onPrimary: c['primary-foreground'],
		onSurface: c.foreground,
		onSurfaceVariant: c['muted-foreground'],
		outline: c['muted-foreground'],
		surfaceContainerHighest: c.input,
		secondaryContainer: c.input
	});
	const isMaterial = $derived(compose.available && (native ?? controls.native));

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
				onIsOnChange={onchange}
				modifiers={[
					toggleStyle('button'),
					buttonStyle('plain'),
					disabledModifier(disabled),
					frame({ maxWidth: Infinity, minHeight: 44, alignment: 'leading' })
				]}
			>
				<swiftUI.Label
					title={label ?? ''}
					systemImage={checked ? 'checkmark.square.fill' : 'square'}
					modifiers={[foregroundStyle(checked ? c.primary : c['muted-foreground'])]}
				/>
			</swiftUI.Toggle>
		</swiftUI.Host>
		{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
	</view>
{:else if isMaterial}
	<view class={className}>
		<compose.Host colorOverrides={roles}>
			<compose.Checkbox bind:checked {label} enabled={!disabled} onCheckedChange={onchange} />
		</compose.Host>
		{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
	</view>
{:else}
<button
	type="button"
	role="checkbox"
	aria-checked={checked}
	aria-label={label}
	{disabled}
	class="flex min-h-12 flex-row items-center gap-3 active:opacity-80 {disabled ? 'opacity-50' : ''} {className}"
	ontap={toggle}
>
	<view
		class="flex h-6 w-6 items-center justify-center rounded border-2 {checked
			? 'border-primary bg-primary'
			: 'border-muted-foreground'}"
	>
		{#if checked}
			<view class="mark border-primary-foreground"></view>
		{/if}
	</view>
	{#if label}<text class="flex-1 text-base text-foreground">{label}</text>{/if}
	{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
</button>
{/if}

<style>
	.mark {
		width: 7px;
		height: 12px;
		margin-top: -3px;
		border-style: solid;
		border-width: 0 2px 2px 0;
		transform: rotate(45deg);
	}
</style>
