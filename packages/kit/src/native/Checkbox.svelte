<script>
	import ComposeCheckbox from './ComposeCheckbox.svelte';
	import ComposeHost from './ComposeHost.svelte';
	import Drawn from '../drawn/Checkbox.svelte';
	import HiddenField from './HiddenField.svelte';
	import SwiftHost from './SwiftHost.svelte';
	import SwiftLabel from './SwiftLabel.svelte';
	import SwiftToggle from './SwiftToggle.svelte';
	import { colors, controlRoles, system } from './theme.js';
	import { buttonStyle, disabled as off, foregroundStyle, frame, toggleStyle } from '../swift-ui-modifiers.js';

	let { checked = $bindable(false), label, name, disabled = false, onchange, native, class: className = '' } = $props();
	const whose = $derived(system(native));
</script>

{#if whose}
	<view class={className}>
		{#if whose === 'ios'}
			<SwiftHost>
				<SwiftToggle
					bind:isOn={checked}
					onIsOnChange={onchange}
					modifiers={[
						toggleStyle('button'),
						buttonStyle('plain'),
						off(disabled),
						frame({ maxWidth: Infinity, minHeight: 44, alignment: 'leading' })
					]}
				>
					<SwiftLabel
						title={label ?? ''}
						systemImage={checked ? 'checkmark.square.fill' : 'square'}
						modifiers={[foregroundStyle(checked ? colors().primary : colors()['muted-foreground'])]}
					/>
				</SwiftToggle>
			</SwiftHost>
		{:else}
			<ComposeHost colorOverrides={controlRoles()}>
				<ComposeCheckbox bind:checked {label} enabled={!disabled} onCheckedChange={onchange} />
			</ComposeHost>
		{/if}
		<HiddenField {name} {checked} />
	</view>
{:else}
	<Drawn bind:checked {label} {name} {disabled} {onchange} class={className} />
{/if}
