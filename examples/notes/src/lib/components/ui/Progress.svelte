<!-- A bar that fills up. Without a value it moves by itself. -->
<script lang="ts">
	import { controls } from '@sveltynx/kit/components';
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import { fillMaxWidth, semantics } from '@sveltynx/kit/jetpack-compose/modifiers';
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import { accessibilityLabel, progressViewStyle, tint } from '@sveltynx/kit/swift-ui/modifiers';
	import { theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Props {
		/** From 0 to 100. Leave it out when you do not know how far it is. */
		value?: number;
		/** What a screen reader says. */
		'aria-label'?: string;
		/** `false` draws the bar here even where the platform has its own. */
		native?: boolean;
		class?: string;
	}
	let { value, 'aria-label': label = 'Progress', native, class: className = '' }: Props = $props();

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

	const percent = $derived(Math.round(Math.min(100, Math.max(0, value ?? 0))));
</script>

{#if swiftUI.available && (native ?? controls.native)}
	<swiftUI.Host class={className}>
		<swiftUI.ProgressView
			value={value === undefined ? undefined : percent / 100}
			modifiers={[progressViewStyle('linear'), tint(c.primary), accessibilityLabel(label)]}
		/>
	</swiftUI.Host>
{:else if isMaterial}
	<compose.Host colorOverrides={roles} class={className} aria-label={label}>
		<compose.LinearProgressIndicator
			progress={value === undefined ? undefined : percent / 100}
			modifiers={[fillMaxWidth(), semantics({ contentDescription: label })]}
		/>
	</compose.Host>
{:else}
<view
	class="h-2 w-full overflow-hidden rounded-full bg-input {className}"
	role="progressbar"
	aria-label={label}
	aria-valuetext={value === undefined ? undefined : `${percent}%`}
>
	{#if value === undefined}
		<view class="slide h-2 rounded-full bg-primary"></view>
	{:else}
		<view class="h-2 rounded-full bg-primary" style="width: {percent}%"></view>
	{/if}
</view>
{/if}

<style>
	.slide {
		width: 40%;
		animation: slide 1200ms ease-in-out infinite;
	}
	@keyframes slide {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(250%);
		}
	}
</style>
