<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { DOMAttributes } from 'svelte/elements';

	interface Props extends Pick<DOMAttributes<EventTarget>, 'ontap'> {
		/** The text. An icon alone needs an `aria-label`. */
		children?: Snippet;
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
		outline: 'border border-border',
		ghost: ''
	};
	const texts = {
		default: 'text-primary-foreground',
		secondary: 'text-foreground',
		destructive: 'text-destructive-foreground',
		outline: 'text-foreground',
		ghost: 'text-foreground'
	};
	const sizes = { default: 'h-12 px-5', sm: 'h-10 px-3', icon: 'h-12 w-12' };

	// Lynx lets a flex item shrink below its content, which would break the label inside a word.
	const box = $derived(
		`flex shrink-0 flex-row items-center justify-center gap-2 rounded-lg active:opacity-70 ${boxes[variant]} ${sizes[size]} ${disabled ? 'opacity-50' : ''} ${className}`
	);
</script>

{#snippet content()}
	{@render icon?.()}
	{#if children}
		<text class="text-base font-medium {texts[variant]}">{@render children()}</text>
	{/if}
{/snippet}

{#if href}
	<a {href} class={box} {...rest}>{@render content()}</a>
{:else}
	<button {type} {disabled} class={box} {...rest}>{@render content()}</button>
{/if}
