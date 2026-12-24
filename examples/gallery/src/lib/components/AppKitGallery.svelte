<script>
	import { Text, View } from '@sveltynx/kit/components';
	import * as appKit from '@sveltynx/kit/app-kit';

	let date = $state(Date.now());
	let time = $state(Date.now());
	let count = $state(3);
	let color = $state('#0a84ffff');
	let level = $state(0.6);
	let password = $state('');
	let advanced = $state(false);
	let selected = $state('inbox');
	let opened = $state('');
	let alerting = $state(false);
	let confirming = $state(false);
	let sheet = $state(false);
	let popover = $state(false);
	let said = $state('');

	const rows = [
		{ id: 'inbox', title: 'Inbox', subtitle: '12 unread', symbol: 'tray' },
		{ id: 'drafts', title: 'Drafts', subtitle: '2 drafts', symbol: 'doc' },
		{ id: 'sent', title: 'Sent', symbol: 'paperplane' },
		{ id: 'archive', title: 'Archive', symbol: 'archivebox' },
		{ id: 'trash', title: 'Trash', symbol: 'trash' }
	];
</script>

<View class="flex flex-col gap-5">
	<Text class="text-sm font-medium text-muted-foreground" role="heading" aria-level="2">AppKit</Text>

	<appKit.ContextMenu
		items={[
			{ label: 'Copy', symbol: 'doc.on.doc', onPress: () => (said = 'Copy') },
			{ label: 'Share', symbol: 'square.and.arrow.up', menu: [{ label: 'Mail', onPress: () => (said = 'Mail') }] },
			{ divider: true },
			{ label: 'Delete', symbol: 'trash', role: 'destructive', onPress: () => (said = 'Delete') }
		]}
	>
		<View class="rounded-lg border border-border p-4"><Text class="text-sm">Right-click here{said ? `: ${said}` : ''}</Text></View>
	</appKit.ContextMenu>

	<View class="flex flex-row flex-wrap gap-3">
		<appKit.Button label="Alert" onPress={() => (alerting = true)} />
		<appKit.Button label="Delete…" onPress={() => (confirming = true)} />
		<appKit.Button label="Sheet" onPress={() => (sheet = true)} />
		<appKit.Popover bind:presented={popover}>
			<appKit.Button label="Popover" onPress={() => (popover = !popover)} />
			{#snippet content()}
				<Text class="text-sm font-semibold">Popover</Text>
				<appKit.Stepper label="Copies" bind:value={count} min={1} max={10} />
			{/snippet}
		</appKit.Popover>
	</View>

	<appKit.Form>
		<appKit.Section title="Date and time" footer="NSDatePicker in its field, graphical and time styles.">
			<appKit.FormRow label="Day"><appKit.DatePicker bind:value={date} /></appKit.FormRow>
			<appKit.FormRow label="Time"><appKit.DatePicker bind:value={time} mode="time" /></appKit.FormRow>
			<appKit.FormRow label="Calendar" last><appKit.DatePicker bind:value={date} variant="graphical" /></appKit.FormRow>
		</appKit.Section>

		<appKit.Section title="Values">
			<appKit.FormRow label="Copies"><appKit.Stepper bind:value={count} min={1} max={10} /></appKit.FormRow>
			<appKit.FormRow label="Accent color"><appKit.ColorWell bind:value={color} /></appKit.FormRow>
			<appKit.FormRow label="Storage">
				<View style="width: 180px; display: flex"><appKit.LevelIndicator value={level} warning={0.7} critical={0.9} /></View>
			</appKit.FormRow>
			<appKit.FormRow label="Rating" last><appKit.LevelIndicator value={count} max={5} variant="rating" /></appKit.FormRow>
		</appKit.Section>

		<appKit.Section title="Account">
			<appKit.FormRow label="Password">
				<appKit.SecureTextField bind:value={password} placeholder="Required" style="width: 200px" />
			</appKit.FormRow>
			<appKit.FormRow label="Help" last>
				<appKit.Link label="Privacy policy" url="https://www.apple.com/legal/privacy/" />
			</appKit.FormRow>
		</appKit.Section>
	</appKit.Form>

	<appKit.Disclosure label="Advanced" bind:expanded={advanced}>
		<appKit.Label label="Hidden until expanded" symbol="eye" />
		<appKit.Stepper label="Retries" bind:value={count} min={0} max={10} />
	</appKit.Disclosure>

	<appKit.Separator />

	<appKit.Table items={rows} bind:selected onOpen={(id) => (opened = id)} label="Mailboxes" style="height: 190px" />
	<Text class="text-sm text-muted-foreground">Selected {selected}{opened ? `, opened ${opened}` : ''}</Text>

	<appKit.Alert
		bind:presented={alerting}
		title="Update available"
		message="Notes 2.0 is ready to install."
		variant="informational"
		actions={[{ label: 'Install', onPress: () => (said = 'Install') }, { label: 'Later', role: 'cancel' }]}
	/>
	<appKit.Alert
		bind:presented={confirming}
		title="Delete this note?"
		message="You can't undo this action."
		actions={[{ label: 'Delete', role: 'destructive', onPress: () => (said = 'Deleted') }, { label: 'Cancel', role: 'cancel' }]}
	/>
	<appKit.Sheet bind:presented={sheet}>
		<Text class="text-base font-semibold">New folder</Text>
		<appKit.TextField placeholder="Name" />
		<View class="flex flex-row justify-end gap-2">
			<appKit.Button label="Cancel" onPress={() => (sheet = false)} />
			<appKit.Button label="Create" bezel="prominent" onPress={() => (sheet = false)} />
		</View>
	</appKit.Sheet>
</View>
