<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import * as appKit from '@sveltynx/kit/app-kit';
	import * as winUI from '@sveltynx/kit/win-ui';
	import { ui } from '@sveltynx/kit/ui';
	import { theme } from 'sveltynx/device';

	let { signedIn }: { signedIn: boolean } = $props();

	const mainItems = [
		{ href: '/', label: 'All Notes' },
		{ href: '/search', label: 'Search' },
		{ href: '/settings', label: 'Settings' }
	];
	const gallery = { href: '/components', label: 'Components' };
	const items = $derived(signedIn ? [...mainItems, gallery] : [gallery, { href: '/login', label: 'Sign In' }]);
	const dark = $derived(theme.current === 'dark');

	function selected(href: string) {
		const route = page.route.id;
		return href === '/' ? route === '/' || route?.startsWith('/notes/') : route === href;
	}

	// On the Mac the window draws the sidebar: AppKit's source list beside the page, under the traffic
	// lights, with the toolbar's button that hides it.
	const native = appKit.hasAppKit('Sidebar');
	const symbols: Record<string, string> = {
		'/': 'note.text',
		'/search': 'magnifyingglass',
		'/settings': 'gearshape',
		'/components': 'square.grid.2x2',
		'/login': 'person.crop.circle'
	};
	const entry = (item: { href: string; label: string }) => ({ id: item.href, label: item.label, symbol: symbols[item.href] });
	const sections = $derived(
		signedIn
			? [
					{ title: 'Notes', items: mainItems.slice(0, 2).map(entry) },
					{ title: 'App', items: [mainItems[2], gallery].map(entry) }
				]
			: items.map(entry)
	);
	const current = $derived(items.find((item) => selected(item.href))?.href);

	// On Windows the window draws it too: WinUI's NavigationView over Mica, under a tall title bar.
	const fluent = !native && winUI.hasWinUI('NavigationView');
	const glyphs: Record<string, string> = {
		'/': '\uE70B',
		'/search': '\uE721',
		'/settings': '\uE713',
		'/components': '\uF0E2',
		'/login': '\uE77B'
	};
	const pane = (item: { href: string; label: string }) => ({ id: item.href, label: item.label, glyph: glyphs[item.href] });
	const paneSections = $derived(
		signedIn
			? [
					{ title: 'Notes', items: mainItems.slice(0, 2).map(pane) },
					{ title: 'App', items: [mainItems[2], gallery].map(pane) }
				]
			: items.map(pane)
	);
</script>

{#if native}
	<appKit.Sidebar items={sections} selected={current} onSelect={(href) => href !== current && void goto(href)} />
	{#if signedIn}
		<appKit.Toolbar items={[{ label: 'New Note', symbol: 'square.and.pencil', onPress: () => void goto('/notes/new') }]} />
	{/if}
{:else if fluent}
	<winUI.NavigationView
		title="Notes"
		items={paneSections}
		selected={current}
		actions={signedIn ? [{ id: 'new', label: 'New Note', glyph: '\uE710', onPress: () => void goto('/notes/new') }] : []}
		onSelect={(href) => href !== current && void goto(href)}
	/>
{:else}
	<View
		id="notes-desktop-sidebar"
		class="h-full w-[218px] shrink-0 border-r border-border px-3 pt-4"
		style="background-color: {dark ? '#222225' : '#f4f4f6'};"
	>
		<View class="flex h-10 flex-row items-center px-2">
			<Text class="text-[15px] font-semibold text-foreground" role="heading" aria-level="2">Notes</Text>
		</View>
		{#if signedIn}
			<View class="mb-3 px-2">
				<ui.Button label="New Note" variant="outlined" style="width: 100%;" onPress={() => void goto('/notes/new')} />
			</View>
		{/if}
		<View role="navigation" aria-label="Notes sidebar" class="gap-0.5">
			{#each items as item (item.href)}
				{@const active = selected(item.href)}
				{@const foreground = active ? (dark ? '#e3edff' : '#173c70') : 'var(--foreground)'}
				<a
					href={item.href}
					aria-current={active ? 'page' : undefined}
					class="flex h-8 flex-row items-center rounded-md px-3"
					style="background-color: {active ? (dark ? '#344866' : '#dce8f8') : 'transparent'};"
				>
					<Text class="text-[13px] {active ? 'font-medium' : ''}" style="color: {foreground};">{item.label}</Text>
				</a>
			{/each}
		</View>
	</View>
{/if}
