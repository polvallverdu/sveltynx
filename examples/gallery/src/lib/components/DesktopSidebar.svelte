<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import * as appKit from '@sveltynx/kit/app-kit';
	import * as winUI from '@sveltynx/kit/win-ui';
	import { ui } from '@sveltynx/kit/ui';
	import { theme } from 'sveltynx/device';

	const items = [
		{ href: '/components', label: 'Components' },
		{ href: '/list', label: 'List' },
		{ href: '/form', label: 'Form' },
		{ href: '/settings', label: 'Settings' }
	];
	const dark = $derived(theme.current === 'dark');

	const selected = (href: string) => Boolean(page.route.id?.startsWith(href));

	// On the Mac the window draws the sidebar: AppKit's source list beside the page, under the traffic
	// lights, with the toolbar's button that hides it.
	const native = appKit.hasAppKit('Sidebar');
	const symbols: Record<string, string> = {
		'/components': 'square.grid.2x2',
		'/list': 'list.bullet',
		'/form': 'rectangle.and.pencil.and.ellipsis',
		'/settings': 'gearshape'
	};
	const entry = (item: { href: string; label: string }) => ({ id: item.href, label: item.label, symbol: symbols[item.href] });
	const sections = [
		{ title: 'Gallery', items: items.slice(0, 3).map(entry) },
		{ title: 'App', items: items.slice(3).map(entry) }
	];
	const current = $derived(items.find((item) => selected(item.href))?.href);

	// On Windows the window draws it too: WinUI's NavigationView over Mica, under a tall title bar.
	const fluent = !native && winUI.hasWinUI('NavigationView');
	const glyphs: Record<string, string> = {
		'/components': '\uF0E2',
		'/list': '\uE8FD',
		'/form': '\uE70F',
		'/settings': '\uE713'
	};
	const pane = (item: { href: string; label: string }) => ({ id: item.href, label: item.label, glyph: glyphs[item.href] });
	const paneSections = [
		{ title: 'Gallery', items: items.slice(0, 3).map(pane) },
		{ title: 'App', items: items.slice(3).map(pane) }
	];
</script>

{#if native}
	<appKit.Sidebar items={sections} selected={current} onSelect={(href) => href !== current && void goto(href)} />
	<appKit.Toolbar items={[{ label: 'Fill In a Form', symbol: 'square.and.pencil', onPress: () => void goto('/form') }]} />
{:else if fluent}
	<winUI.NavigationView
		title="Gallery"
		items={paneSections}
		selected={current}
		actions={[{ id: 'form', label: 'Fill In a Form', glyph: '\uE710', onPress: () => void goto('/form') }]}
		onSelect={(href) => href !== current && void goto(href)}
	/>
{:else}
	<View
		id="gallery-desktop-sidebar"
		class="h-full w-[218px] shrink-0 border-r border-border px-3 pt-4"
		style="background-color: {dark ? '#222225' : '#f4f4f6'};"
	>
		<View class="flex h-10 flex-row items-center px-2">
			<Text class="text-[15px] font-semibold text-foreground" role="heading" aria-level="2">Gallery</Text>
		</View>
		<View class="mb-3 px-2">
			<ui.Button label="Fill In a Form" variant="outlined" style="width: 100%;" onPress={() => void goto('/form')} />
		</View>
		<View role="navigation" aria-label="Gallery sidebar" class="gap-0.5">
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
