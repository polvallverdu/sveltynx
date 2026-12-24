<script>
	import ComposeHost from './ComposeHost.svelte';
	import ComposeLinearProgressIndicator from './ComposeLinearProgressIndicator.svelte';
	import Drawn from '../drawn/Progress.svelte';
	import SwiftHost from './SwiftHost.svelte';
	import SwiftProgressView from './SwiftProgressView.svelte';
	import { colors, controlRoles, system } from './theme.js';
	import { fillMaxWidth, semantics } from '../jetpack-compose-modifiers.js';
	import { accessibilityLabel, progressViewStyle, tint } from '../swift-ui-modifiers.js';

	let { value, 'aria-label': label = 'Progress', native, class: className = '' } = $props();
	const whose = $derived(system(native));
	// Of 1, where the prop is of 100. Without a value it moves by itself.
	const part = $derived(value === undefined ? undefined : Math.round(Math.min(100, Math.max(0, value))) / 100);
</script>

{#if whose === 'ios'}
	<SwiftHost class={className}>
		<SwiftProgressView value={part} modifiers={[progressViewStyle('linear'), tint(colors().primary), accessibilityLabel(label)]} />
	</SwiftHost>
{:else if whose === 'android'}
	<ComposeHost colorOverrides={controlRoles()} class={className} aria-label={label}>
		<ComposeLinearProgressIndicator progress={part} modifiers={[fillMaxWidth(), semantics({ contentDescription: label })]} />
	</ComposeHost>
{:else}
	<Drawn {value} aria-label={label} class={className} />
{/if}
