<script>
	import { device } from 'sveltynx/device';
	import AppKitDatePicker from './AppKitDatePicker.svelte';
	import { hasAppKit } from './appkit-context.js';
	import WinUIDatePicker from './WinUIDatePicker.svelte';
	import { hasWinUI } from './winui-context.js';
	import ComposeBasicAlertDialog from './ComposeBasicAlertDialog.svelte';
	import ComposeDatePickerDialog from './ComposeDatePickerDialog.svelte';
	import ComposeFilledTonalButton from './ComposeFilledTonalButton.svelte';
	import ComposeHost from './ComposeHost.svelte';
	import ComposeRow from './ComposeRow.svelte';
	import ComposeSpacer from './ComposeSpacer.svelte';
	import ComposeText from './ComposeText.svelte';
	import ComposeTextButton from './ComposeTextButton.svelte';
	import ComposeTimePicker from './ComposeTimePicker.svelte';
	import SwiftDatePicker from './SwiftDatePicker.svelte';
	import { inHost } from './compose-context.js';
	import { fromUtcDay, shownDate, shownTime, toUtcDay } from '../date-time.js';
	import { weight } from '../jetpack-compose-modifiers.js';
	import { disabled as off } from '../swift-ui-modifiers.js';

	// `value` is a moment, in milliseconds since 1970: what `Date.now()` gives.
	let { value = $bindable(Date.now()), onValueChange, mode = 'date', label, disabled = false, modifiers } = $props();
	const hosted = device.platform === 'android' && inHost();
	const swift = { date: 'date', time: 'hourAndMinute', datetime: 'dateAndTime' };
	let picksDay = $state(false);
	let picksTime = $state(false);

	function set(next) {
		value = next;
		onValueChange?.(next);
	}

	function setTime({ hour, minute }) {
		const moment = new Date(value);
		moment.setHours(hour, minute, 0, 0);
		set(moment.getTime());
	}
</script>

{#snippet material()}
	<ComposeRow horizontalArrangement={{ spacedBy: 8 }} verticalAlignment="center">
		{#if label}
			<ComposeText>{label}</ComposeText>
			<ComposeSpacer modifiers={[weight(1)]} />
		{/if}
		{#if mode !== 'time'}
			<ComposeFilledTonalButton label={shownDate(value)} enabled={!disabled} onClick={() => (picksDay = true)} />
		{/if}
		{#if mode !== 'date'}
			<ComposeFilledTonalButton label={shownTime(value)} enabled={!disabled} onClick={() => (picksTime = true)} />
		{/if}
		<!-- Material's calendar counts days from midnight in UTC, whatever the phone's time zone. -->
		<ComposeDatePickerDialog
			bind:visible={picksDay}
			value={toUtcDay(value)}
			onValueChange={(day) => set(fromUtcDay(day, value))}
		/>
		<ComposeBasicAlertDialog bind:visible={picksTime}>
			<ComposeTimePicker
				hour={new Date(value).getHours()}
				minute={new Date(value).getMinutes()}
				onValueChange={setTime}
			/>
			<ComposeTextButton label="OK" onClick={() => (picksTime = false)} />
		</ComposeBasicAlertDialog>
	</ComposeRow>
{/snippet}

{#if device.platform === 'ios'}
	<SwiftDatePicker {label} {value} onValueChange={set} displayedComponents={swift[mode]} modifiers={[off(disabled), modifiers]} />
{:else if hosted}
	{@render material()}
{:else if device.platform === 'android'}
	<ComposeHost>{@render material()}</ComposeHost>
{:else if hasAppKit('DatePicker')}
	<view style="display: flex; flex-direction: row; align-items: center; gap: 12px; min-height: 28px">
		{#if label}<text style="flex: 1; font-size: 13px">{label}</text>{/if}
		<AppKitDatePicker {value} {mode} {label} {disabled} onChange={set} />
	</view>
{:else if hasWinUI('DatePicker')}
	<view style="display: flex; flex-direction: row; align-items: center; gap: 12px; min-height: 32px">
		{#if label}<text style="flex: 1; font-size: 14px">{label}</text>{/if}
		<WinUIDatePicker {value} {mode} {label} {disabled} onChange={set} />
	</view>
{/if}
