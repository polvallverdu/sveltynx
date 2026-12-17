<script lang="ts">
	import { controls } from '@sveltynx/kit/components';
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
	const material = $derived(controls.available && (native ?? controls.native));

	function toggle() {
		checked = !checked;
		onchange?.(checked);
	}
</script>

{#if material}
	<view class="flex min-h-12 flex-row items-center justify-between gap-3 {className}">
		{#if label}<text class="flex-1 text-base text-foreground" aria-hidden="true" ontap={toggle}>{label}</text>{/if}
		<native-switch
			{checked}
			is-disabled={disabled}
			thumb-on={c['primary-foreground']}
			thumb-off={c['muted-foreground']}
			track-on={c.primary}
			track-off={c.input}
			outline={c['muted-foreground']}
			aria-label={label}
			onchange={(event: { detail: { checked: boolean } }) => {
				checked = event.detail.checked;
				onchange?.(checked);
			}}
		></native-switch>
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
