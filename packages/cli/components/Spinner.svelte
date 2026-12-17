<!-- Shows that something is loading. -->
<script lang="ts">
	import { controls } from '@sveltynx/kit/components';
	import * as material from '@sveltynx/kit/material';
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import { accessibilityLabel, controlSize, progressViewStyle, tint } from '@sveltynx/kit/swift-ui/modifiers';
	import { theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Props {
		size?: keyof typeof sizes;
		/** What a screen reader says. */
		'aria-label'?: string;
		/** `false` draws the ring here even where the platform has its own. */
		native?: boolean;
		class?: string;
	}
	let { size = 'default', 'aria-label': label = 'Loading', native, class: className = '' }: Props = $props();

	const sizes = { sm: 'h-4 w-4 border-2', default: 'h-6 w-6 border-2', lg: 'h-10 w-10 border-4' };
	const pixels = { sm: 16, default: 24, lg: 40 };
	const c = $derived(tokens[scheme.current]);
	// Android's own, in the colors of theme.json. See @sveltynx/kit/material.
	const isMaterial = $derived(material.available && (native ?? controls.native));
</script>

{#if swiftUI.available && (native ?? controls.native)}
	<swiftUI.Host matchContents class={className}>
		<swiftUI.ProgressView
			modifiers={[
				progressViewStyle('circular'),
				controlSize(size === 'sm' ? 'small' : size === 'lg' ? 'large' : 'regular'),
				tint(c.primary),
				accessibilityLabel(label)
			]}
		/>
	</swiftUI.Host>
{:else if isMaterial}
	<material.CircularProgressIndicator
		size={pixels[size]}
		color={c.primary}
		class={className}
		aria-label={label}
	/>
{:else}
	<view class="ring rounded-full {sizes[size]} {className}" role="progressbar" aria-label={label}></view>
{/if}

<style>
	.ring {
		border-style: solid;
		border-color: var(--border);
		border-top-color: var(--primary);
		animation: spin 800ms linear infinite;
	}
	@keyframes spin {
		from {
			transform: rotate(0deg);
		}
		to {
			transform: rotate(360deg);
		}
	}
</style>
