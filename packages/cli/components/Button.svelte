<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { DOMAttributes } from 'svelte/elements';
	import { Blur, controls } from '@sveltynx/kit/components';
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import { fillMaxWidth, height, semantics } from '@sveltynx/kit/jetpack-compose/modifiers';
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import * as swift from '@sveltynx/kit/swift-ui/modifiers';
	import { theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Props extends Pick<DOMAttributes<EventTarget>, 'ontap'> {
		/** The text. An icon alone needs an `aria-label`. */
		children?: Snippet;
		/**
		 * `false` draws the button here on Android and iOS. Otherwise the platform shows its own button, in
		 * your colors, unless it is a link or a `type="submit"`. It is also drawn here when it has an
		 * `icon`, which the platform's button cannot show, except on iOS with a `systemImage`, and on
		 * Android when it is `glass`.
		 */
		native?: boolean;
		icon?: Snippet;
		/** SF Symbol for the iOS button, in the place of `icon`. */
		systemImage?: string;
		variant?: keyof typeof boxes;
		size?: keyof typeof sizes;
		type?: 'button' | 'submit';
		/** Makes it a link. */
		href?: string;
		disabled?: boolean;
		class?: string;
		'aria-label'?: string;
	}
	let {
		children,
		native,
		ontap,
		icon,
		systemImage,
		variant = 'default',
		size = 'default',
		type = 'button',
		href,
		disabled = false,
		class: className = '',
		...rest
	}: Props = $props();

	const boxes = {
		default: 'bg-primary',
		secondary: 'bg-secondary',
		destructive: 'bg-destructive',
		outline: 'border border-input bg-background',
		ghost: '',
		glass: 'border border-border bg-glass'
	};
	const texts = {
		default: 'text-primary-foreground',
		secondary: 'text-secondary-foreground',
		destructive: 'text-destructive-foreground',
		outline: 'text-foreground',
		ghost: 'text-foreground',
		glass: 'text-foreground'
	};
	const sizes = { default: 'h-12 px-5', sm: 'h-10 px-4', lg: 'h-14 px-6', icon: 'h-12 w-12' };

	const c = $derived(tokens[scheme.current]);
	// Android's own button, from Jetpack Compose. Material's roles, in the colors of theme.json.
	type Look = { as: typeof compose.Button; roles: Record<string, string>; tint: string; label?: string };
	const looks: Record<Exclude<keyof typeof boxes, 'glass'>, Look> = $derived({
		default: {
			as: compose.Button,
			tint: c.primary,
			label: c['primary-foreground'],
			roles: { primary: c.primary, onPrimary: c['primary-foreground'] }
		},
		secondary: {
			as: compose.FilledTonalButton,
			// SwiftUI writes the label in it, on a pale shade of it.
			tint: c['secondary-foreground'],
			roles: { secondaryContainer: c.secondary, onSecondaryContainer: c['secondary-foreground'] }
		},
		destructive: {
			as: compose.Button,
			tint: c.destructive,
			label: c['destructive-foreground'],
			roles: { primary: c.destructive, onPrimary: c['destructive-foreground'] }
		},
		outline: {
			as: compose.OutlinedButton,
			tint: c.foreground,
			roles: { primary: c.foreground, outline: c.input, outlineVariant: c.input }
		},
		ghost: { as: compose.TextButton, tint: c.foreground, roles: { primary: c.foreground } }
	});
	const look = $derived(variant === 'glass' ? undefined : looks[variant]);
	const isCompose = $derived(
		compose.available && (native ?? controls.native) && look !== undefined && !icon && !href && type === 'button'
	);
	// SwiftUI cannot draw a view of the page either. Its own icon is `systemImage`.
	const isSwiftUI = $derived(
		swiftUI.available && (native ?? controls.native) && (!icon || !!systemImage) && !href && type === 'button'
	);
	const swiftVariants = {
		default: 'borderedProminent', secondary: 'bordered', destructive: 'borderedProminent',
		outline: 'bordered', ghost: 'plain', glass: 'glass'
	} as const;
	const swiftSizes = { default: 'large', sm: 'regular', lg: 'extraLarge', icon: 'large' } as const;
	// The label takes the width the button is given, so a wide button is wide to the finger too.
	const stretch = swift.frame({ maxWidth: Infinity });
	// SwiftUI writes white on any color.
	const ink = $derived(look?.label && !disabled ? swift.foregroundStyle(look.label) : undefined);
	// The heights of `sizes`.
	const heights = { default: 48, sm: 40, lg: 56, icon: 48 };
	// Lynx lets a flex item shrink below its content, which would break the label inside a word.
	const box = $derived(
		`flex shrink-0 flex-row items-center justify-center gap-2 rounded-lg transition-transform duration-100 active:scale-95 active:opacity-80 ${boxes[variant]} ${sizes[size]} ${disabled ? 'opacity-50' : ''} ${className}`
	);
</script>

{#snippet content()}
	{@render icon?.()}
	{#if children}
		<text class="text-base font-medium {texts[variant]}">{@render children()}</text>
	{/if}
{/snippet}

{#if isSwiftUI}
	<!-- SwiftUI sizes the button. A class that makes it wider, such as w-full, stretches it. -->
	<swiftUI.Host matchContents class={className}>
		<swiftUI.Button
			role={variant === 'destructive' ? 'destructive' : undefined}
			onPress={() => (ontap as (() => void) | undefined)?.()}
			modifiers={[
				swift.buttonStyle(swiftVariants[variant]),
				swift.controlSize(swiftSizes[size]),
				swift.tint(look?.tint ?? c.foreground),
				swift.disabled(disabled),
				rest['aria-label'] ? swift.accessibilityLabel(rest['aria-label']) : undefined
			]}
		>
			{#if children && systemImage}
				<swiftUI.Label {systemImage} modifiers={[stretch, ink]}>{@render children()}</swiftUI.Label>
			{:else if children}
				<swiftUI.Text modifiers={[stretch, ink]}>{@render children()}</swiftUI.Text>
			{:else if systemImage}
				<swiftUI.Image systemName={systemImage} modifiers={[ink]} />
			{/if}
		</swiftUI.Button>
	</swiftUI.Host>
{:else if isCompose && look}
	<!-- Compose sizes the button. A class that makes it wider, such as w-full, stretches it. -->
	<compose.Host matchContents colorOverrides={look.roles} class={className}>
		<look.as
			enabled={!disabled}
			onClick={() => (ontap as (() => void) | undefined)?.()}
			modifiers={[
				height(heights[size]),
				fillMaxWidth(),
				rest['aria-label'] ? semantics({ contentDescription: rest['aria-label'] }) : undefined
			]}
		>
			{#if children}<compose.Text>{@render children()}</compose.Text>{/if}
		</look.as>
	</compose.Host>
{:else if variant === 'glass'}
	<!-- The blur behind it is the phone's own, which a link or a button of the page cannot have. -->
	<Blur class="rounded-lg">
		{#if href}
			<a {href} class={box} {ontap} {...rest}>{@render content()}</a>
		{:else}
			<button {type} {disabled} class={box} {ontap} {...rest}>{@render content()}</button>
		{/if}
	</Blur>
{:else if href}
	<a {href} class={box} {ontap} {...rest}>{@render content()}</a>
{:else}
	<button {type} {disabled} class={box} {ontap} {...rest}>{@render content()}</button>
{/if}
