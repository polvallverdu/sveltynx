<script>
	import ComposeMaterialTheme from './ComposeMaterialTheme.svelte';
	import Drawn from '../drawn/Select.svelte';
	import { colors, system } from './theme.js';
	import { tint } from '../swift-ui-modifiers.js';
	import UiPicker from './UiPicker.svelte';

	let {
		items,
		value = $bindable(),
		label,
		placeholder = 'Choose',
		name,
		disabled = false,
		onchange,
		native,
		class: className = ''
	} = $props();

	const whose = $derived(system(native));
	const roles = $derived.by(() => {
		const c = colors();
		return {
			primary: c.ring,
			onSurface: c.foreground,
			onSurfaceVariant: c['muted-foreground'],
			outline: c.input,
			surfaceContainer: c.card
		};
	});
	const isChosen = $derived(items.some((item) => item.value === value));
	// Until something is chosen, the menu of iOS shows the placeholder as one more option.
	const options = $derived(whose === 'ios' && !isChosen ? [{ value: '', label: placeholder }, ...items] : items);

	function choose(next) {
		if (!next) return;
		value = next;
		onchange?.(next);
	}
</script>

{#if whose}
	<view class="{whose === 'ios' ? 'sveltynx-select-row' : ''} {className}">
		<!-- Material writes the label over the field. -->
		{#if label && whose === 'ios'}<text class="sveltynx-select-text">{label}</text>{/if}
		<ComposeMaterialTheme colorOverrides={roles}>
			<UiPicker
				variant="menu"
				{options}
				label={label ?? placeholder}
				value={isChosen ? value : ''}
				{disabled}
				onValueChange={choose}
				modifiers={[tint(colors().foreground)]}
			/>
		</ComposeMaterialTheme>
		{#if name}<input type="hidden" {name} value={value ?? ''} />{/if}
	</view>
{:else}
	<Drawn {items} bind:value {label} {placeholder} {name} {disabled} {onchange} class={className} />
{/if}
