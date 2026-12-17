<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { DOMAttributes } from 'svelte/elements';
	import { controls } from '@sveltynx/kit/components';
	import { theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Props extends Pick<DOMAttributes<EventTarget>, 'ontap'> {
		/** The text. An icon alone needs an `aria-label`. */
		children?: Snippet;
		/**
		 * The text, for the platform's own button. With it the phone draws Material's button, in your
		 * colors. Without it, or with an `icon`, a `href` or `type="submit"`, the button is drawn here.
		 */
		label?: string;
		/** `false` draws the button here even where the platform has its own. */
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
		label,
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

	const c = $derived(tokens[scheme.current]);
	const looks = $derived({
		default: { variant: 'filled', container: c.primary, content: c['primary-foreground'] },
		secondary: { variant: 'filled', container: c.secondary, content: c['secondary-foreground'] },
		destructive: { variant: 'filled', container: c.destructive, content: c['destructive-foreground'] },
		outline: { variant: 'outlined', content: c.foreground, outline: c.input },
		ghost: { variant: 'text', content: c.foreground }
	});
	const look = $derived(variant === 'glass' ? undefined : looks[variant]);
	const material = $derived(
		controls.available &&
			(native ?? controls.native) &&
			label !== undefined &&
			look !== undefined &&
			!icon &&
			!href &&
			type === 'button' &&
			size !== 'icon'
	);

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

{#if material && look}
	<native-button
		{label}
		{...look}
		is-disabled={disabled}
		class="{sizes[size].split(' ')[0]} {className}"
		onpress={ontap}
		aria-label={rest['aria-label']}
	></native-button>
{:else if href}
	<a {href} class={box} {style} {ontap} {...rest}>{@render content()}</a>
{:else}
	<button {type} {disabled} class={box} {style} {ontap} {...rest}>
		{#if label !== undefined && !children}<text class="text-base font-medium {texts[variant]}">{label}</text>{:else}{@render content()}{/if}
	</button>
{/if}
