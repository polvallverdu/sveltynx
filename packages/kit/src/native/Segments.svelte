<script>
	import ComposeMaterialTheme from './ComposeMaterialTheme.svelte';
	import Drawn from '../drawn/Segments.svelte';
	import { colors, system } from './theme.js';
	import UiPicker from './UiPicker.svelte';

	let { items, value = $bindable(), onchange, native, class: className = '' } = $props();
	const roles = $derived.by(() => {
		const c = colors();
		return {
			surface: c.background,
			onSurface: c.foreground,
			outline: c.input,
			secondaryContainer: c.primary,
			onSecondaryContainer: c['primary-foreground']
		};
	});

	function choose(next) {
		value = next;
		onchange?.(next);
	}
</script>

{#if system(native)}
	<view class={className}>
		<ComposeMaterialTheme colorOverrides={roles}>
			<UiPicker options={items} {value} onValueChange={choose} />
		</ComposeMaterialTheme>
	</view>
{:else}
	<Drawn {items} bind:value {onchange} class={className} />
{/if}
