<script>
	import { device } from 'sveltynx/device';
	import ComposeSlider from './ComposeSlider.svelte';
	import SwiftSlider from './SwiftSlider.svelte';
	import AppKitSlider from './AppKitSlider.svelte';
	import { hasAppKit } from './appkit-context.js';
	import WinUISlider from './WinUISlider.svelte';
	import { hasWinUI } from './winui-context.js';
	import DesktopSlider from './DesktopSlider.svelte';
	import { isDesktop } from './desktop.js';
	import { disabled as off } from '../swift-ui-modifiers.js';

	let { value = $bindable(0), onValueChange, min = 0, max = 1, step, disabled = false, modifiers } = $props();
	// Material counts the stops between the ends, where the others take the size of a step.
	const steps = $derived(step > 0 ? Math.max(0, Math.round((max - min) / step) - 1) : 0);

	function set(next) {
		value = next;
		onValueChange?.(next);
	}
</script>

{#if device.platform === 'ios'}
	<SwiftSlider {value} {min} {max} {step} onValueChange={set} modifiers={[off(disabled), modifiers]} />
{:else if hasAppKit('Slider')}
	<AppKitSlider {value} {min} {max} step={step ?? 0} {disabled} onChange={set} />
{:else if hasWinUI('Slider')}
	<WinUISlider {value} {min} {max} step={step ?? 0} {disabled} onChange={set} />
{:else if isDesktop()}
	<DesktopSlider {value} {min} {max} step={step ?? 0} {disabled} onChange={set} />
{:else if device.platform === 'android'}
	<ComposeSlider {value} {min} {max} {steps} enabled={!disabled} onValueChange={set} />
{/if}
