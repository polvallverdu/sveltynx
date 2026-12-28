<script>
	import ComposeCircularProgressIndicator from './ComposeCircularProgressIndicator.svelte';
	import ComposeHost from './ComposeHost.svelte';
	import Drawn from '../drawn/Spinner.svelte';
	import SwiftHost from './SwiftHost.svelte';
	import SwiftProgressView from './SwiftProgressView.svelte';
	import { colors, controlRoles, system } from './theme.js';
	import { semantics } from '../jetpack-compose-modifiers.js';
	import { accessibilityLabel, controlSize, progressViewStyle, tint } from '../swift-ui-modifiers.js';

	let { size = 'default', 'aria-label': label = 'Loading', native, class: className = '' } = $props();
	const whose = $derived(system(native));
	const pixels = { sm: 16, default: 24, lg: 40 };
	const swiftSizes = { sm: 'small', default: 'regular', lg: 'large' };
</script>

{#if whose === 'ios'}
	<SwiftHost matchContents class={className}>
		<SwiftProgressView
			modifiers={[
				progressViewStyle('circular'),
				controlSize(swiftSizes[size]),
				tint(colors().primary),
				accessibilityLabel(label)
			]}
		/>
	</SwiftHost>
{:else if whose === 'android'}
	<!-- Its size is known, so it needs none of what `matchContents` does, which would keep it at the start
	     of a parent that centers what is in it. -->
	<ComposeHost
		colorOverrides={controlRoles()}
		class={className}
		style="width: {pixels[size]}px; height: {pixels[size]}px;"
	>
		<ComposeCircularProgressIndicator
			size={pixels[size]}
			strokeWidth={pixels[size] / 8}
			modifiers={[semantics({ contentDescription: label })]}
		/>
	</ComposeHost>
{:else}
	<Drawn {size} aria-label={label} class={className} />
{/if}
