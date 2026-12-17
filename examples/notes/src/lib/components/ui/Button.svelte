<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { DOMAttributes } from 'svelte/elements';
	import { controls } from '@sveltynx/kit/components';
	import * as material from '@sveltynx/kit/material';
	import { theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Props extends Pick<DOMAttributes<EventTarget>, 'ontap'> {
		/** The text. An icon alone needs an `aria-label`. */
		children?: Snippet;
		/**
		 * `false` draws the button here on Android too. Otherwise Android shows Material's own button, in
		 * your colors, unless it is a link, a `type="submit"` or `glass`.
		 */
		native?: boolean;
		icon?: Snippet;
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

	// Android's own button, in the colors of theme.json. See @sveltynx/kit/material.
	const c = $derived(tokens[scheme.current]);
	type Look = { as: typeof material.Button; colors: material.ButtonColors; borderColor?: string };
	const looks: Record<Exclude<keyof typeof boxes, 'glass'>, Look> = $derived({
		default: { as: material.Button, colors: { containerColor: c.primary, contentColor: c['primary-foreground'] } },
		secondary: {
			as: material.FilledTonalButton,
			colors: { containerColor: c.secondary, contentColor: c['secondary-foreground'] }
		},
		destructive: {
			as: material.Button,
			colors: { containerColor: c.destructive, contentColor: c['destructive-foreground'] }
		},
		outline: { as: material.OutlinedButton, colors: { contentColor: c.foreground }, borderColor: c.input },
		ghost: { as: material.TextButton, colors: { contentColor: c.foreground } }
	});
	const look = $derived(variant === 'glass' ? undefined : looks[variant]);
	const isMaterial = $derived(
		material.available && (native ?? controls.native) && look !== undefined && !href && type === 'button'
	);
	// The heights of `sizes`, with Material's padding. A small one still takes 48 pixels for the finger.
	const fits = {
		default: { height: 48, style: undefined },
		sm: { height: 40, style: 'padding: 0 16px' },
		lg: { height: 56, style: 'padding: 0 28px' },
		icon: { height: 48, style: 'width: 48px; padding: 0' }
	};

	// Where the phone cannot blur what is behind, only the tint shows.
	const style = $derived(variant === 'glass' ? 'backdrop-filter: blur(20px)' : undefined);
	const box = $derived(
		`flex flex-row items-center justify-center gap-2 rounded-lg transition-transform duration-100 active:scale-95 active:opacity-80 ${boxes[variant]} ${sizes[size]} ${disabled ? 'opacity-50' : ''} ${className}`
	);
</script>

{#snippet content()}
	{@render icon?.()}
	{#if children}
		<text class="text-base font-medium {texts[variant]}">{@render children()}</text>
	{/if}
{/snippet}

{#if isMaterial && look}
	<look.as
		colors={look.colors}
		borderColor={look.borderColor}
		enabled={!disabled}
		class={className}
		height={fits[size].height}
		style={fits[size].style}
		aria-label={rest['aria-label']}
		onClick={() => (ontap as (() => void) | undefined)?.()}
	>
		{@render icon?.()}
		{#if children}<material.Text>{@render children()}</material.Text>{/if}
	</look.as>
{:else if href}
	<a {href} class={box} {style} {ontap} {...rest}>{@render content()}</a>
{:else}
	<button {type} {disabled} class={box} {style} {ontap} {...rest}>{@render content()}</button>
{/if}
