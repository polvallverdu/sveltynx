<script>
	import { submit } from 'sveltynx/internal/defaults';
	import ComposeButton from './ComposeButton.svelte';
	import ComposeFilledTonalButton from './ComposeFilledTonalButton.svelte';
	import ComposeHost from './ComposeHost.svelte';
	import ComposeOutlinedButton from './ComposeOutlinedButton.svelte';
	import ComposeText from './ComposeText.svelte';
	import ComposeTextButton from './ComposeTextButton.svelte';
	import Drawn from '../drawn/Button.svelte';
	import SwiftButton from './SwiftButton.svelte';
	import SwiftHost from './SwiftHost.svelte';
	import SwiftImage from './SwiftImage.svelte';
	import SwiftLabel from './SwiftLabel.svelte';
	import SwiftText from './SwiftText.svelte';
	import { getRouter } from './router.js';
	import { colors, system } from './theme.js';
	import { fillMaxWidth, height, semantics } from '../jetpack-compose-modifiers.js';
	import * as swift from '../swift-ui-modifiers.js';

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
	} = $props();

	const label = $derived(rest['aria-label']);
	let host = $state.raw();
	/** The system's button has no event of the page. This one says which button it was, as a menu opens next to it. */
	function tap() {
		const event = {
			type: 'tap',
			detail: {},
			currentTarget: host,
			target: host,
			defaultPrevented: false,
			preventDefault: () => (event.defaultPrevented = true),
			// The system keeps the tap to itself, so nothing around the button hears it.
			stopPropagation() {}
		};
		ontap?.(event);
		if (event.defaultPrevented) return;
		if (href) void getRouter().goto(href, {}, 'link');
		else if (type === 'submit') {
			const form = host?.closest('form');
			if (form) submit(form);
		}
	}
	const c = $derived(colors());
	/** Material's button for each variant, its roles, and SwiftUI's `tint` and color of the words. */
	const look = $derived(
		{
			default: {
				Material: ComposeButton,
				roles: { primary: c.primary, onPrimary: c['primary-foreground'] },
				tint: c.primary,
				ink: c['primary-foreground']
			},
			secondary: {
				Material: ComposeFilledTonalButton,
				roles: { secondaryContainer: c.secondary, onSecondaryContainer: c['secondary-foreground'] },
				// SwiftUI writes the label in it, on a pale shade of it.
				tint: c['secondary-foreground']
			},
			destructive: {
				Material: ComposeButton,
				roles: { primary: c.destructive, onPrimary: c['destructive-foreground'] },
				tint: c.destructive,
				ink: c['destructive-foreground']
			},
			outline: {
				Material: ComposeOutlinedButton,
				roles: { primary: c.foreground, outline: c.input, outlineVariant: c.input },
				tint: c.foreground
			},
			ghost: { Material: ComposeTextButton, roles: { primary: c.foreground }, tint: c.foreground },
			glass: { tint: c.foreground }
		}[variant]
	);
	// The system's button cannot show a view of the page in it, so an `icon` is drawn here, unless iOS has
	// a `systemImage` for it. A button with a name is a part of what its form sends, so that one stays a
	// `<button>` of the page. Android has no button of glass.
	const whose = $derived.by(() => {
		if (type === 'submit' && rest.name) return undefined;
		const found = system(native);
		if (found === 'ios') return !icon || systemImage ? found : undefined;
		return look.Material && !icon ? found : undefined;
	});

	/** Those that `controls.css` gives the drawn one. */
	const heights = { default: 48, sm: 40, lg: 56, icon: 48 };
	const swiftVariants = {
		default: 'borderedProminent', secondary: 'bordered', destructive: 'borderedProminent',
		outline: 'bordered', ghost: 'plain', glass: 'glass'
	};
	const swiftSizes = { default: 'large', sm: 'regular', lg: 'extraLarge', icon: 'large' };
	// The label takes the width the button is given, so a wide button is wide to the finger too. Around
	// `plain` SwiftUI puts nothing: without a size of its own it is as small as its words, only they can be
	// tapped, and two next to each other read as one. The space at its sides is that of Material's.
	const isPlain = $derived(swiftVariants[variant] === 'plain');
	const touch = $derived(isPlain ? swift.contentShape(swift.shapes.rectangle()) : undefined);
	const stretch = $derived([
		isPlain ? swift.padding({ horizontal: 12 }) : undefined,
		swift.frame({ maxWidth: Infinity, ...(isPlain ? { minHeight: heights[size] } : {}) }),
		touch
	]);
	const square = $derived(
		isPlain ? [swift.frame({ minWidth: heights[size], minHeight: heights[size] }), touch] : undefined
	);
	// SwiftUI writes white on any color.
	const ink = $derived(look.ink && !disabled ? swift.foregroundStyle(look.ink) : undefined);
</script>

<!-- The system sizes the button. A class that makes it wider, such as w-full, stretches it. -->
{#if whose === 'ios'}
	<SwiftHost bind:element={host} matchContents class={className}>
		<SwiftButton
			role={variant === 'destructive' ? 'destructive' : undefined}
			onPress={tap}
			modifiers={[
				swift.buttonStyle(swiftVariants[variant]),
				swift.controlSize(swiftSizes[size]),
				swift.tint(look.tint),
				swift.disabled(disabled),
				label ? swift.accessibilityLabel(label) : undefined
			]}
		>
			{#if children && systemImage && size !== 'icon'}
				<SwiftLabel {systemImage} modifiers={[stretch, ink]}>{@render children()}</SwiftLabel>
			{:else if children && !systemImage}
				<SwiftText modifiers={[stretch, ink]}>{@render children()}</SwiftText>
			{:else if systemImage}
				<SwiftImage systemName={systemImage} modifiers={[square, ink]} />
			{/if}
		</SwiftButton>
	</SwiftHost>
{:else if whose === 'android'}
	<ComposeHost bind:element={host} matchContents colorOverrides={look.roles} class={className}>
		<look.Material
			enabled={!disabled}
			onClick={tap}
			modifiers={[height(heights[size]), fillMaxWidth(), label ? semantics({ contentDescription: label }) : undefined]}
		>
			{#if children}<ComposeText>{@render children()}</ComposeText>{/if}
		</look.Material>
	</ComposeHost>
{:else}
	<Drawn {children} {icon} {variant} {size} {type} {href} {disabled} {ontap} class={className} {...rest} />
{/if}
