<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { device } from 'sveltynx/device';
	import { getDrawer, Icon, ScrollView, View } from '@sveltynx/kit/components';
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import {
		background, fillMaxWidth, padding as composePadding, shapes, size, weight, width
	} from '@sveltynx/kit/jetpack-compose/modifiers';
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import { hasAppKit } from '@sveltynx/kit/app-kit';
	import { hasWinUI } from '@sveltynx/kit/win-ui';
	import { accessibilityLabel, buttonBorderShape, buttonStyle, controlSize, frame } from '@sveltynx/kit/swift-ui/modifiers';
	import { alert } from '@sveltynx/dialogs';
	import * as ui from '@sveltynx/kit/ui';
	import { Column, controls, Host, NavigationBar, Row, Spacer, TabBar, Text } from '@sveltynx/kit/ui';
	import ComposeGallery from '#lib/components/ComposeGallery.svelte';
	import UniversalGallery from '#lib/components/UniversalGallery.svelte';
	import AppKitGallery from '#lib/components/AppKitGallery.svelte';
	import WinUIGallery from '#lib/components/WinUIGallery.svelte';
	import SwiftGallery from '#lib/components/SwiftGallery.svelte';
	import PlatformSearch from '#lib/components/PlatformSearch.svelte';
	import logo from '#lib/assets/logo.png';
	import Accordion from '#lib/components/ui/Accordion.svelte';
	import Alert from '#lib/components/ui/Alert.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Empty from '#lib/components/ui/Empty.svelte';
	import Glass from '#lib/components/ui/Glass.svelte';
	import Progress from '#lib/components/ui/Progress.svelte';
	import RadioGroup from '#lib/components/ui/RadioGroup.svelte';
	import Search from '#lib/components/ui/Search.svelte';
	import Separator from '#lib/components/ui/Separator.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import Stepper from '#lib/components/ui/Stepper.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import Toggle from '#lib/components/ui/Toggle.svelte';

	const info = ['M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18', 'M12 11v5', 'M12 8h.01'];
	const warning = ['M12 3L2 20h20L12 3', 'M12 10v4', 'M12 17h.01'];
	const bold = ['M7 5h6a3.5 3.5 0 0 1 0 7H7', 'M7 12h7a3.5 3.5 0 0 1 0 7H7V5'];
	const inbox = ['M4 13l3-8h10l3 8v6H4v-6', 'M4 13h5a3 3 0 0 0 6 0h5'];

	const speeds = [
		{ value: 'slow', label: 'Slow' },
		{ value: 'normal', label: 'Normal' },
		{ value: 'fast', label: 'Fast' }
	] as const;
	const questions = [
		{ value: 'price', title: 'What does it cost?', answer: 'Nothing. The components are yours once copied.' },
		{ value: 'phone', title: 'Does it run on a phone?', answer: 'Yes, from the same file as the website.' },
		{ value: 'change', title: 'Can I change it?', answer: 'It is a file in your app, so change it as you like.' }
	];

	const stripes = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#eab308'];

	const desktop = device.platform === 'desktop';
	let uiSpeed = $state('normal');
	let uiLevel = $state(0.4);
	let uiName = $state('');
	let uiMore = $state(false);
	// The Mac shows the categories in the window's toolbar, through the universal TabBar.
	const toolbarTabs = hasAppKit('ToolbarTabs');
	const drawer = desktop ? undefined : getDrawer();
	function openDrawer() {
		if (drawer) drawer.open = true;
	}
	const moreIcon = 'M5 12h.01M12 12h.01M19 12h.01';
	const tabs = [
		{
			href: 'controls', label: 'Controls', systemImage: 'slider.horizontal.3',
			iconPath: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 5v4', 'M9 15v4']
		},
		{
			href: 'search', label: 'Search', systemImage: 'magnifyingglass',
			iconPath: ['M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14', 'M20 20l-4-4']
		},
		{ href: 'more', label: 'More', systemImage: 'gearshape', iconPath: moreIcon }
	];
	let active = $state('controls');
	let result = $state('');
	let volume = $state(0.4);
	let platformQuery = $state('');
	const glassy = $derived(compose.available && controls.style === 'glass');
	const floatsTabs = $derived((swiftUI.available || glassy) && !page.data.user);

	function back() {
		if (history.length > 1) history.back();
		else void goto(page.data.user ? '/settings' : '/login');
	}

	async function showDialog() {
		const answer = await alert('Save this note?', 'You can keep editing it later.', [
			{ text: 'Cancel', style: 'cancel' },
			{ text: 'Discard', style: 'destructive' },
			{ text: 'Save' }
		]);
		result = answer === 2 ? 'Saved' : answer === 1 ? 'Discarded' : 'Canceled';
	}

	let wifi = $state(true);
	let remember = $state(false);
	let progress = $state(40);
	let reminders = $state(false);
	let includeArchived = $state(false);
	let speed = $state<'slow' | 'normal' | 'fast'>('normal');
	let open = $state<string[]>(['price']);
	let many = $state<string[]>([]);
	let bolded = $state(true);
	let starred = $state(false);
	let quantity = $state(2);
	let query = $state('Milk');
</script>

<View class="relative flex h-full flex-col">
	{#if desktop && !toolbarTabs}
		<view class="flex h-11 shrink-0 flex-row items-center gap-1 border-b border-border px-4" role="tablist" aria-label="Component categories">
			{#each tabs as tab (tab.href)}
				<button
					type="button"
					role="tab"
					aria-selected={active === tab.href}
					class="flex h-7 flex-row items-center justify-center rounded-md px-3 {active === tab.href ? 'bg-muted' : ''}"
					ontap={() => (active = tab.href)}
				>
					<text class="text-[13px] {active === tab.href ? 'font-medium text-foreground' : 'text-muted-foreground'}">{tab.label}</text>
				</button>
			{/each}
		</view>
	{/if}
	<ScrollView orientation="vertical" class="flex-1">
		<!-- The system's bar on iOS, which the page scrolls behind. Drawn here on Android and the website. -->
		<NavigationBar
			title="Components"
			onBack={desktop ? undefined : back}
			items={[
				{
					label: 'More options',
					systemImage: 'ellipsis',
					icon: moreIcon,
					menu: [
						...(!desktop ? [{ label: 'Open drawer', systemImage: 'line.3.horizontal', onPress: openDrawer }] : []),
						{ label: 'Show dialog', systemImage: 'text.bubble', onPress: showDialog }
					]
				}
			]}
		/>
		<view class="flex flex-col gap-6 p-4">
			{#if active !== 'more'}
				<PlatformSearch bind:value={platformQuery} />
			{/if}
			{#if active !== 'search'}
				<view class="flex flex-col gap-3">
					{#if swiftUI.available}
						<!-- One SwiftUI tree: SwiftUI lays these out, and the glass of the pair merges. -->
						<swiftUI.Host>
							<swiftUI.VStack alignment="leading" spacing={16} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' })]}>
								<swiftUI.HStack spacing={12}>
									<swiftUI.Button
										label="Open drawer"
										onPress={openDrawer}
										modifiers={[buttonStyle('glass'), controlSize('large')]}
									/>
									<swiftUI.Button
										label="Show dialog"
										onPress={showDialog}
										modifiers={[buttonStyle('glassProminent'), controlSize('large')]}
									/>
								</swiftUI.HStack>
								<swiftUI.GlassEffectContainer spacing={40}>
									<swiftUI.HStack spacing={4} modifiers={[buttonStyle('glass'), buttonBorderShape('circle'), controlSize('large')]}>
										<swiftUI.Button
											systemImage="line.3.horizontal"
											onPress={openDrawer}
											modifiers={[accessibilityLabel('Open drawer')]}
										/>
										<swiftUI.Button systemImage="ellipsis" onPress={showDialog} modifiers={[accessibilityLabel('Show dialog')]} />
									</swiftUI.HStack>
								</swiftUI.GlassEffectContainer>
							</swiftUI.VStack>
						</swiftUI.Host>
					{:else if compose.available}
						<!-- One Compose tree: Compose lays these out, with Material's shapes, ripples and shadows. -->
						<compose.Host>
							<compose.Column verticalArrangement={{ spacedBy: 16 }} modifiers={[fillMaxWidth()]}>
								<compose.Row horizontalArrangement={{ spacedBy: 12 }} verticalAlignment="center">
									<compose.FilledTonalButton onClick={openDrawer}>
										<compose.Icon name="menu" size={18} />
										<compose.Spacer modifiers={[width(8)]} />
										<compose.Text>Open drawer</compose.Text>
									</compose.FilledTonalButton>
									<compose.Button label="Show dialog" onClick={showDialog} />
								</compose.Row>
								<compose.ElevatedCard modifiers={[fillMaxWidth()]}>
									<compose.Row
										verticalAlignment="center"
										horizontalArrangement={{ spacedBy: 16 }}
										modifiers={[composePadding(16)]}
									>
										<compose.Box
											contentAlignment="center"
											modifiers={[size(40), background('primaryContainer', shapes.circle)]}
										>
											<compose.Icon name="star" tint="onPrimaryContainer" />
										</compose.Box>
										<compose.Column modifiers={[weight(1)]}>
											<compose.Text style="titleMedium">Jetpack Compose</compose.Text>
											<compose.Text style="bodyMedium" color="onSurfaceVariant">
												Material 3, in the colors of this phone
											</compose.Text>
										</compose.Column>
										<compose.DropdownMenu
											items={[
												{ label: 'Open drawer', name: 'menu', onClick: openDrawer },
												{ label: 'Show dialog', name: 'info', onClick: showDialog }
											]}
										>
											<compose.IconButton name="moreVert" contentDescription="More" />
										</compose.DropdownMenu>
									</compose.Row>
								</compose.ElevatedCard>
								<compose.Slider bind:value={volume} />
							</compose.Column>
						</compose.Host>
					{:else}
						<view class="flex flex-row gap-3">
							{#if !desktop}<Button ontap={openDrawer}>Open drawer</Button>{/if}
							<Button ontap={showDialog}>Show dialog</Button>
						</view>
					{/if}
					{#if result}<text class="text-foreground" role="status">{result}</text>{/if}
				</view>

				<!-- The same code on every platform: SwiftUI on iOS, Material on Android, HTML on the website. -->
				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Universal</text>
					<Host>
						<Column spacing={12}>
							<Row spacing={12} alignment="center">
								<ui.Button label="Filled" onPress={() => (result = 'Filled')} />
								<ui.Button label="Outlined" variant="outlined" onPress={() => (result = 'Outlined')} />
								<ui.Button label="Text" variant="text" onPress={() => (result = 'Text')} />
							</Row>
							<ui.Switch label="Wi-Fi" bind:value={wifi} />
							<ui.Checkbox label="Remember this network" bind:value={remember} />
							{#if desktop}
								<!-- Drawn by Lynx in the system's look, so they scroll with the page. -->
								<ui.Picker options={speeds} bind:value={uiSpeed} label="Speed" />
								<Row spacing={12} alignment="center">
									<ui.Picker options={speeds} bind:value={uiSpeed} label="Speed" variant="menu" />
									<ui.Menu
										label="Actions"
										items={[
											{ label: 'Duplicate', onPress: () => (result = 'Duplicate') },
											{ label: 'Archive', onPress: () => (result = 'Archive') }
										]}
									/>
								</Row>
								<ui.Slider bind:value={uiLevel} />
								<ui.TextInput bind:value={uiName} placeholder="Network name" aria-label="Network name" />
								<ui.Collapsible label="Advanced" bind:isExpanded={uiMore}>
									<Text>Speed {uiSpeed}, level {Math.round(uiLevel * 100)}%, name {uiName || 'none'}</Text>
								</ui.Collapsible>
							{/if}
							<Row spacing={8} alignment="center">
								<Text>Network</Text>
								<Spacer flexible />
								<Text textStyle={{ color: '#8e8e93' }}>{wifi ? 'Connected' : 'Off'}</Text>
							</Row>
						</Column>
					</Host>
					<!-- Outside a Host, a view makes its own. -->
					<ui.Button label="A button on its own" variant="outlined" onPress={() => (result = 'On its own')} />
					{#if compose.available}
						<!-- Android drawn after iOS: glass that blurs the page, in place of Material. -->
						<ui.Switch
							label="Liquid Glass"
							value={glassy}
							onValueChange={(on) => (controls.style = on ? 'glass' : 'native')}
						/>
					{/if}
				</view>
			{/if}

			{#if active === 'more' && compose.available}
				<ComposeGallery />
			{:else if active === 'more' && swiftUI.available}
				<SwiftGallery />
			{:else if active === 'more' && hasAppKit('Table')}
				<AppKitGallery />
			{:else if active === 'more' && hasWinUI('ListView')}
				<WinUIGallery />
			{/if}
			{#if active === 'more'}
				<UniversalGallery />
			{/if}

			{#if active === 'controls'}
				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Spinner</text>
					<view class="flex flex-row items-center gap-4">
						<Spinner size="sm" />
						<Spinner />
						<Spinner size="lg" />
					</view>
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Progress</text>
					<Progress value={progress} />
					<Progress />
					<view class="flex flex-row gap-2">
						<Button size="sm" variant="outline" ontap={() => (progress = Math.max(0, progress - 20))}>Less</Button>
						<Button size="sm" variant="outline" ontap={() => (progress = Math.min(100, progress + 20))}>More</Button>
					</view>
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Switch and Checkbox</text>
					<Switch label="Reminders" bind:checked={reminders} />
					<Checkbox label="Include archived notes" bind:checked={includeArchived} />
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Badge</text>
					<view class="flex flex-row flex-wrap items-center gap-2">
						<Badge>New</Badge>
						<Badge variant="secondary">Draft</Badge>
						<Badge variant="destructive">Late</Badge>
						<Badge variant="outline">3</Badge>
					</view>
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Avatar</text>
					<view class="flex flex-row items-center gap-3">
						<Avatar name="Ada Lovelace" size="sm" />
						<Avatar name="Grace Hopper" />
						<Avatar name="Alan Turing" size="lg" src={logo} />
						<Avatar name="No Picture" src="https://sveltynx.invalid/missing.png" />
					</view>
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Separator</text>
					<text class="text-base text-foreground">Above</text>
					<Separator />
					<view class="flex h-6 flex-row items-center gap-3">
						<text class="text-base text-foreground">Left</text>
						<Separator orientation="vertical" />
						<text class="text-base text-foreground">Right</text>
					</view>
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Skeleton</text>
					<view class="flex flex-row items-center gap-3">
						<Skeleton class="h-12 w-12 rounded-full" />
						<view class="flex flex-1 flex-col gap-2">
							<Skeleton class="h-4 w-full" />
							<Skeleton class="h-4 w-24" />
						</view>
					</view>
				</view>

				<RadioGroup label="Speed" name="speed" items={speeds} bind:value={speed} />

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Accordion, one open</text>
					<Accordion items={questions} bind:value={open}>
						{#snippet content(item)}
							<text class="text-base text-muted-foreground">{item.answer}</text>
						{/snippet}
					</Accordion>
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Accordion, several open</text>
					<Accordion items={questions} type="multiple" bind:value={many}>
						{#snippet content(item)}
							<text class="text-base text-muted-foreground">{item.answer}</text>
						{/snippet}
					</Accordion>
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Alert</text>
					<Alert title="Heads up" description="Your notes are saved on this phone.">
						{#snippet icon()}<Icon path={info} class="text-foreground" />{/snippet}
					</Alert>
					<Alert variant="destructive" title="It failed" description="Check your connection and try again.">
						{#snippet icon()}<Icon path={warning} class="text-destructive" />{/snippet}
					</Alert>
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Toggle</text>
					<view class="flex flex-row items-center gap-2">
						<Toggle size="icon" bind:pressed={bolded} aria-label="Bold">
							{#snippet icon(pressed)}
								<Icon path={bold} class={pressed ? 'text-primary-foreground' : 'text-foreground'} />
							{/snippet}
						</Toggle>
						<Toggle bind:pressed={starred}>Starred</Toggle>
						<Toggle disabled>Locked</Toggle>
					</view>
				</view>

				<Stepper label="Quantity" name="quantity" min={0} max={10} bind:value={quantity} />

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Search</text>
					<Search bind:value={query} placeholder="Find a note" />
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Glass</text>
					<view class="relative h-40 overflow-hidden rounded-xl">
						<view class="flex flex-row">
							{#each stripes as color (color)}
								<view class="h-40 flex-1" style="background-color: {color}"></view>
							{/each}
						</view>
						<Glass class="absolute bottom-3 left-3 right-3 flex flex-row items-center justify-between rounded-2xl border border-border px-4 py-2">
							<text class="text-base font-medium text-foreground">A floating bar</text>
							<Button size="sm" variant="glass">Glass</Button>
						</Glass>
					</view>
				</view>

				<view class="flex flex-col gap-3">
					<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">Empty</text>
					<Empty title="No notes yet" description="Notes you write show up here.">
						{#snippet icon()}<Icon path={inbox} class="text-muted-foreground" size={28} />{/snippet}
						{#snippet action()}<Button href="/notes/new">New note</Button>{/snippet}
					</Empty>
				</view>
			{/if}
		</view>
		{#if floatsTabs}
			<view style="height: 78px; margin-bottom: var(--safe-bottom); flex-shrink: 0"></view>
		{/if}
	</ScrollView>
	{#if toolbarTabs || (!desktop && !page.data.user && (!swiftUI.available || !drawer?.open))}
		<TabBar items={tabs} {active} floating={floatsTabs} onSelect={(href) => (active = href)} />
	{/if}
</View>
