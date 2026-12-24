<script module>
	// How high UIKit made its bar the last time, so the next page starts with the right space.
	const heights = { small: 44, large: 96 };
</script>

<script>
	import { getContext } from 'svelte';
	import { device } from 'sveltynx/device';
	import ComposeHost from './ComposeHost.svelte';
	import TopAppBar from './ComposeTopAppBar.svelte';
	import GlassNavigationBar from './GlassNavigationBar.svelte';
	import Icon from './Icon.svelte';
	import AppKitToolbar from './AppKitToolbar.svelte';
	import { hasAppKit } from './appkit-context.js';
	import { isGlass } from './controls.svelte.js';
	import { SCREEN, TAB } from './tab.js';

	// `items` are the buttons on the right: { label, systemImage, icon, onPress, menu }. `systemImage`
	// is an SF Symbol for iOS, and `icon` a path for the other platforms, and for iOS without a symbol. A
	// `menu` is a list of the same.
	let { title = '', large = false, onBack, items = [], leadingItems = [], tint, transparent = false, class: className = '' } = $props();

	const FLOATS = 'position: absolute; top: 0; left: 0; right: 0; z-index: 10';
	const back = 'M15 5l-7 7 7 7';
	const compose = ({ onPress, icon, systemImage, menu, ...item }) => ({
		...item,
		path: icon,
		onClick: onPress,
		...(menu && { menu: menu.map(compose) })
	});
	let open = $state();
	const tab = getContext(TAB);
	// Next to tabs at the top UIKit puts the title of a page that goes back in a row of its own.
	const kind = $derived((large ? 'large' : 'small') + (tab?.top && onBack ? 'Below' : ''));
	// svelte-ignore state_referenced_locally
	let height = $state(heights[kind] ?? heights[large ? 'large' : 'small']);
	if (device.platform === 'ios') {
		const screen = getContext(SCREEN);
		$effect.pre(() => {
			if (!screen) return;
			screen.bars.value = screen.bars.peek() + 1;
			return () => (screen.bars.value = screen.bars.peek() - 1);
		});
	}
	// A large title gets smaller as the page scrolls. The scroll view itself keeps its space free then.
	let inset = $state(true);

	// The phone answers with an id, as it cannot keep a function.
	const actions = $derived.by(() => {
		const found = new Map();
		const name = (list, prefix) =>
			list.map((item, index) => {
				const id = `${prefix}${index}`;
				if (item.onPress) found.set(id, item.onPress);
				const { onPress, icon, menu, ...rest } = item;
				// As in `Icon`: a path that starts with `m` starts from the corner.
				const path = icon && [icon].flat().map((line) => `M0 0${line}`).join('');
				return { ...rest, id, ...(path && { path }), ...(menu && { menu: name(menu, `${id}.`) }) };
			});
		return { items: name(items, 'i'), leadingItems: name(leadingItems, 'l'), found };
	});
</script>

{#if hasAppKit('Toolbar')}
	<!-- The window's unified toolbar: its title, and the buttons at its trailing edge. -->
	<AppKitToolbar
		{title}
		items={[
			...(onBack ? [{ label: 'Back', symbol: 'chevron.backward', onPress: onBack }] : []),
			...[...leadingItems, ...items].map(function toolbar({ systemImage, icon, menu, ...item }) {
				return { ...item, symbol: systemImage, ...(menu && { menu: menu.map(toolbar) }) };
			})
		]}
	/>
{:else if device.platform === 'ios'}
	<native-screen-header
		flatten={false}
		options={{ title, large, tint, transparent, back: !!onBack, items: actions.items, leadingItems: actions.leadingItems }}
		style="position: absolute; width: 1px; height: 1px"
		onpress={(event) => actions.found.get(event.detail.id)?.()}
		onback={() => onBack?.()}
		onmeasure={({ detail }) => {
			inset = detail.inset;
			if (!inset) heights[kind] = height = detail.height;
		}}
	></native-screen-header>
	{#if !transparent && !(large && inset)}
		<!-- The page starts under the bar, and scrolls behind it. -->
		<view style="height: {height}px; margin-top: var(--safe-top); flex-shrink: 0"></view>
	{/if}
{:else if isGlass()}
	<GlassNavigationBar {title} {onBack} {items} {leadingItems} class={className} />
{:else if device.platform === 'android'}
	<!-- Material's own bar. `icon` is the path of each button, and `onPress` its `onClick`. -->
	<ComposeHost style="margin-top: var(--safe-top); {transparent ? FLOATS : ''}" class={className}>
		<TopAppBar
			{title}
			{large}
			{transparent}
			{onBack}
			items={items.map(compose)}
			leadingItems={leadingItems.map(compose)}
		/>
	</ComposeHost>
{:else}
	<view
		class={className}
		style="display: flex; flex-direction: row; align-items: center; height: 56px; margin-top: var(--safe-top); padding: 0 4px; flex-shrink: 0"
	>
		{#if onBack}
			<button type="button" aria-label="Back" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center" ontap={() => onBack()}>
				<Icon path={back} />
			</button>
		{/if}
		{#each leadingItems as item (item.label)}{@render button(item)}{/each}
		<text role="heading" aria-level="1" style="flex: 1; font-size: 20px; font-weight: 600; padding: 0 12px">{title}</text>
		{#each items as item (item.label)}{@render button(item)}{/each}
	</view>
	{#if open}
		<view style="display: flex; flex-direction: column; align-items: flex-end; padding: 0 8px">
			{#each open.menu as entry (entry.label)}
				<button
					type="button"
					style="height: 48px; padding: 0 16px; display: flex; align-items: center"
					ontap={() => {
						open = undefined;
						entry.onPress?.();
					}}
				><text style="font-size: 16px">{entry.label}</text></button>
			{/each}
		</view>
	{/if}
{/if}

{#snippet button(item)}
	<button
		type="button"
		aria-label={item.label}
		style="min-width: 48px; height: 48px; padding: 0 8px; display: flex; align-items: center; justify-content: center"
		ontap={() => (item.menu ? (open = open === item ? undefined : item) : item.onPress?.())}
	>
		{#if item.icon}<Icon path={item.icon} />{:else}<text style="font-size: 16px">{item.label}</text>{/if}
	</button>
{/snippet}
