<!--
The top of a screen: the system's own bar on the phone, UIKit's on iOS and Material's on Android. The
website has the one drawn here, and `native={false}` draws it on the phone too.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { controls, Icon } from '@sveltynx/kit/components';
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import { type BarItem, NavigationBar } from '@sveltynx/kit/ui';
	import { device, theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Item extends BarItem {
		/** The page that it opens, in place of `onPress`. */
		href?: string;
	}
	interface Props {
		title: string;
		/** Shows an arrow that leads back. This is where it goes if no screen is under this one. */
		back?: string;
		/** Buttons at the end: `{ label, icon, systemImage, href, onPress, menu }`. */
		items?: readonly Item[];
		/** Buttons before the title, such as one that opens the menu. */
		leadingItems?: readonly Item[];
		/** A larger title, on a line of its own. */
		large?: boolean;
		/** The bar floats over a map or a photo and takes no room. Only its buttons show. */
		transparent?: boolean;
		/** The color of the buttons, on iOS. */
		tint?: string;
		/** Comes before the title. The system's bar takes only buttons, so with this it is drawn here. */
		start?: Snippet;
		/** Comes at the end. As with `start`, the bar is then drawn here. */
		actions?: Snippet;
		/** `false` draws the bar here on the phone too. */
		native?: boolean;
		class?: string;
	}

	let {
		title,
		back,
		items = [],
		leadingItems = [],
		large = false,
		transparent = false,
		tint,
		start,
		actions,
		native,
		class: className = ''
	}: Props = $props();

	const isPhone = device.platform === 'ios' || device.platform === 'android';
	const isNative = $derived(isPhone && !start && !actions && (native ?? controls.native));

	const c = $derived(tokens[scheme.current]);
	// Material's roles, in the colors of theme.json.
	const roles = $derived({
		surface: c.background,
		onSurface: c.foreground,
		onSurfaceVariant: c.foreground,
		surfaceContainer: c.card,
		secondaryContainer: c.secondary,
		onSecondaryContainer: c['secondary-foreground'],
		error: c.destructive
	});

	function leave() {
		// The screen before this one keeps its scroll and what was typed. A link opened from outside
		// has none, so it goes to the address instead.
		if (history.length > 1) history.back();
		else if (back) void goto(back);
	}
	function follow(event: Event) {
		event.preventDefault();
		leave();
	}
	const forPhone = ({ href, ...item }: Item): BarItem => (href ? { ...item, onPress: () => void goto(href) } : item);

	let open = $state<Item>();
	const round = $derived(
		`flex h-12 min-w-12 flex-row items-center justify-center rounded-full px-3 active:opacity-70 ${transparent ? 'plate border border-input bg-background' : ''}`
	);
</script>

{#snippet button(item: Item)}
	{#snippet face()}
		{#if item.icon}
			<Icon path={item.icon} class={item.destructive ? 'text-destructive' : 'text-foreground'} />
		{:else}
			<text class="text-base font-medium {item.destructive ? 'text-destructive' : 'text-foreground'}">{item.label}</text>
		{/if}
	{/snippet}
	{#if item.href}
		<a href={item.href} class={round} aria-label={item.label}>{@render face()}</a>
	{:else}
		<button
			type="button"
			class="{round} {item.disabled ? 'opacity-50' : ''}"
			disabled={item.disabled}
			aria-label={item.label}
			ontap={() => (item.menu ? (open = open === item ? undefined : item) : item.onPress?.())}
		>
			{@render face()}
		</button>
	{/if}
{/snippet}

{#if isNative}
	<compose.MaterialTheme colorOverrides={roles}>
		<NavigationBar
			{title}
			{large}
			{transparent}
			tint={tint ?? c.foreground}
			onBack={back ? leave : undefined}
			items={items.map(forPhone)}
			leadingItems={leadingItems.map(forPhone)}
			class={className}
		/>
	</compose.MaterialTheme>
{:else}
	<view
		class="header flex flex-row items-center px-4 {transparent
			? 'floating absolute left-0 right-0 top-0 z-10'
			: 'relative bg-background'} {className}"
	>
		{#if back}
			<a href={back} class="{round} {transparent ? '' : '-ml-3'}" aria-label="Back" ontap={follow}>
				<view class="arrow border-foreground"></view>
			</a>
		{/if}
		{#each leadingItems as item (item.label)}{@render button(item)}{/each}
		{@render start?.()}
		{#if transparent}
			<view class="flex-1"></view>
		{:else}
			<text class="flex-1 font-bold text-foreground {back && !large ? 'text-lg' : 'text-3xl'}" role="heading" aria-level="1">
				{title}
			</text>
		{/if}
		{#each items as item (item.label)}{@render button(item)}{/each}
		{@render actions?.()}
		{#if open?.menu}
			<view class="plate absolute right-4 top-14 z-10 flex min-w-48 flex-col rounded-lg border border-border bg-card py-1">
				{#each open.menu as entry (entry.label)}
					<button
						type="button"
						class="flex h-12 flex-row items-center px-4 active:opacity-70"
						disabled={entry.disabled}
						ontap={() => {
							open = undefined;
							entry.onPress?.();
						}}
					>
						<text class="text-base {entry.destructive ? 'text-destructive' : 'text-foreground'}">{entry.label}</text>
					</button>
				{/each}
			</view>
		{/if}
	</view>
{/if}

<style>
	.header {
		min-height: 56px;
		margin-top: var(--safe-top);
	}
	/* Touches between the buttons go to what is under the bar. */
	.floating {
		pointer-events: none;
	}
	.plate {
		pointer-events: auto;
	}
	.arrow {
		width: 12px;
		height: 12px;
		margin-left: 5px;
		border-style: solid;
		border-width: 0 0 2px 2px;
		transform: rotate(45deg);
	}
</style>
