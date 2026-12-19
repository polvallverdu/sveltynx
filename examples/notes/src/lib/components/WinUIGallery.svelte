<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as winUI from '@sveltynx/kit/win-ui';

	let date = $state(Date.now());
	let count = $state(3);
	let color = $state('#0067c0ff');
	let password = $state('');
	let name = $state('');
	let advanced = $state(false);
	let notify = $state(true);
	let backup = $state(false);
	let theme = $state('system');
	let view = $state('list');
	let level = $state(0.6);
	let selected = $state('inbox');
	let opened = $state('');
	let confirming = $state(false);
	let flyout = $state(false);
	let said = $state('');

	const rows = [
		{ id: 'inbox', title: 'Inbox', subtitle: '12 unread' },
		{ id: 'drafts', title: 'Drafts', subtitle: '2 drafts' },
		{ id: 'sent', title: 'Sent' },
		{ id: 'archive', title: 'Archive' },
		{ id: 'trash', title: 'Deleted items' }
	];
	const themes = [
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' },
		{ value: 'system', label: 'Use system setting' }
	];
	const views = [
		{ value: 'list', label: 'List' },
		{ value: 'grid', label: 'Grid' },
		{ value: 'board', label: 'Board' }
	];
	const colors = $derived(winUI.fluentColors());
</script>

{#snippet row(label: string, control: Snippet)}
	<view style="display: flex; flex-direction: row; align-items: center; gap: 12px; min-height: 48px; padding: 8px 16px; border-bottom: 1px solid {colors.divider}">
		<text style="flex: 1; font-size: 14px; color: {colors.text}">{label}</text>
		{@render control()}
	</view>
{/snippet}

<view class="flex flex-col gap-5">
	<text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">WinUI 3</text>

	<winUI.ContextMenu
		items={[
			{ label: 'Copy', onPress: () => (said = 'Copy') },
			{ label: 'Share', menu: [{ label: 'Mail', onPress: () => (said = 'Mail') }] },
			{ divider: true },
			{ label: 'Delete', role: 'destructive', onPress: () => (said = 'Delete') }
		]}
	>
		<view class="rounded-lg border border-border p-4"><text class="text-sm">Right-click here{said ? `: ${said}` : ''}</text></view>
	</winUI.ContextMenu>

	<view class="flex flex-row flex-wrap items-center gap-3">
		<winUI.Button label="Save" variant="accent" onPress={() => (said = 'Save')} />
		<winUI.Button label="Delete…" onPress={() => (confirming = true)} />
		<winUI.Button label="Subtle" variant="subtle" onPress={() => (said = 'Subtle')} />
		<winUI.DropDownButton
			label="New"
			items={[
				{ label: 'Note', onPress: () => (said = 'New note') },
				{ label: 'Folder', onPress: () => (said = 'New folder') }
			]}
		/>
		<winUI.Flyout bind:presented={flyout}>
			<winUI.Button label="Flyout" onPress={() => (flyout = !flyout)} />
			{#snippet content()}
				<text class="text-sm font-semibold">Copies</text>
				<winUI.NumberBox bind:value={count} min={1} max={10} label="Copies" />
			{/snippet}
		</winUI.Flyout>
	</view>

	<view style="display: flex; flex-direction: column; border-radius: 8px; border: 1px solid {colors.cardBorder}; background-color: {colors.card}">
		{#snippet name_()}<winUI.TextBox bind:value={name} placeholder="Display name" style="width: 220px" />{/snippet}
		{@render row('Name', name_)}
		{#snippet password_()}<winUI.PasswordBox bind:value={password} placeholder="Required" style="width: 220px" />{/snippet}
		{@render row('Password', password_)}
		{#snippet notify_()}<winUI.ToggleSwitch bind:value={notify} label="Notifications" />{/snippet}
		{@render row('Notifications', notify_)}
		{#snippet backup_()}<winUI.CheckBox bind:value={backup} label="Back up to OneDrive" />{/snippet}
		{@render row('Backup', backup_)}
		{#snippet theme_()}<winUI.ComboBox options={themes} bind:value={theme} label="App theme" />{/snippet}
		{@render row('App theme', theme_)}
		{#snippet view_()}<winUI.SelectorBar options={views} bind:value={view} label="View" />{/snippet}
		{@render row('View', view_)}
		{#snippet day_()}<winUI.DatePicker bind:value={date} />{/snippet}
		{@render row('Day', day_)}
		{#snippet time_()}<winUI.DatePicker bind:value={date} mode="time" />{/snippet}
		{@render row('Time', time_)}
		{#snippet copies_()}<winUI.NumberBox bind:value={count} min={1} max={10} label="Copies" />{/snippet}
		{@render row('Copies', copies_)}
		{#snippet color_()}<winUI.ColorPicker bind:value={color} label="Accent color" />{/snippet}
		{@render row('Accent color', color_)}
		{#snippet level_()}<view style="width: 200px; display: flex"><winUI.Slider bind:value={level} label="Volume" /></view>{/snippet}
		{@render row('Volume', level_)}
		{#snippet help_()}<winUI.HyperlinkButton label="Privacy statement" url="https://privacy.microsoft.com/" />{/snippet}
		{@render row('Help', help_)}
	</view>

	<view class="flex flex-col gap-2">
		<winUI.ProgressBar value={level} label="Storage" />
		<view class="flex flex-row items-center gap-3">
			<winUI.ProgressRing label="Syncing" size={24} />
			<text class="text-sm text-muted-foreground">Syncing…</text>
		</view>
	</view>

	<winUI.Expander label="Advanced" bind:expanded={advanced}>
		<text class="text-sm">Hidden until expanded.</text>
		<winUI.CheckBox bind:value={backup} label="Back up to OneDrive" />
	</winUI.Expander>

	<winUI.Separator />

	<winUI.ListView items={rows} bind:selected onOpen={(id) => (opened = id)} label="Folders" style="height: 220px" />
	<text class="text-sm text-muted-foreground">
		Selected {selected}{opened ? `, opened ${opened}` : ''} · {name || 'no name'} · {notify ? 'notify' : 'quiet'} ·
		{backup ? 'backup' : 'no backup'} · {theme} · {view} · {count} · {color} · {Math.round(level * 100)}% · {said}
	</text>

	<winUI.ContentDialog
		bind:presented={confirming}
		title="Delete this note?"
		message="You can't undo this action."
		actions={[{ label: 'Delete', role: 'destructive', onPress: () => (said = 'Deleted') }, { label: 'Cancel', role: 'cancel' }]}
	/>
</view>
