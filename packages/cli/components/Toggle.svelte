<!-- A button that stays pressed until it is tapped again. -->
<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		pressed?: boolean;
		/** The text. An icon alone needs an `aria-label`. */
		children?: Snippet;
		/** It gets whether the toggle is pressed, so the icon can change its color. */
		icon?: Snippet<[pressed: boolean]>;
		size?: keyof typeof sizes;
		disabled?: boolean;
		onchange?: (pressed: boolean) => void;
		class?: string;
		'aria-label'?: string;
	}
	let {
		pressed = $bindable(false),
		children,
		icon,
		size = 'default',
		disabled = false,
		onchange,
		class: className = '',
		...rest
	}: Props = $props();

	const sizes = { default: 'h-10 px-4', icon: 'h-10 w-10' };

	function toggle() {
		pressed = !pressed;
		onchange?.(pressed);
	}
</script>

<button
	type="button"
	role="switch"
	aria-checked={pressed}
	{disabled}
	class="flex flex-row items-center justify-center gap-2 rounded-lg border transition-transform duration-100 active:scale-95 active:opacity-80 {sizes[size]} {pressed
		? 'border-primary bg-primary'
		: 'border-input bg-background'} {disabled ? 'opacity-50' : ''} {className}"
	ontap={toggle}
	{...rest}
>
	{@render icon?.(pressed)}
	{#if children}
		<Text class="text-base font-medium {pressed ? 'text-primary-foreground' : 'text-foreground'}">
			{@render children()}
		</Text>
	{/if}
</button>
