<script lang="ts">
	import * as swiftUI from '@sveltynx/kit/swift-ui';
	import { buttonStyle, font, foregroundStyle, padding } from '@sveltynx/kit/swift-ui/modifiers';

	// More of SwiftUI than the page above shows.
	const fruits = [
		{ value: 'apple', label: 'Apple' },
		{ value: 'pear', label: 'Pear' },
		{ value: 'plum', label: 'Plum' }
	];

	let said = $state('Nothing yet');
	let alerts = $state(false);
	let asks = $state(false);
	let sheet = $state(false);
	let tip = $state(false);
	let fruit = $state('pear');
	let size = $state('pear');
	let when = $state(Date.now());
	let tint = $state('#3b82f6ff');
	let secret = $state('');
	let count = $state(2);
	let more = $state(false);
	let rows = $state(['Milk', 'Bread', 'Eggs']);
</script>

<swiftUI.Host>
	<swiftUI.VStack alignment="leading" spacing={14}>
		<swiftUI.Text modifiers={[font({ style: 'headline' })]}>Over the page</swiftUI.Text>
		<swiftUI.HStack spacing={8}>
			<swiftUI.Alert
				bind:isPresented={alerts}
				title="Delete this note?"
				message="It cannot be brought back."
				actions={[
					{ label: 'Delete', role: 'destructive', onPress: () => (said = 'Deleted') },
					{ label: 'Cancel', role: 'cancel', onPress: () => (said = 'Kept') }
				]}
			>
				<swiftUI.Button label="Alert" onPress={() => (alerts = true)} modifiers={[buttonStyle('bordered')]} />
			</swiftUI.Alert>
			<swiftUI.ConfirmationDialog
				bind:isPresented={asks}
				title="Share this note"
				actions={[
					{ label: 'Copy link', onPress: () => (said = 'Copied') },
					{ label: 'Send by mail', onPress: () => (said = 'Mailed') },
					{ label: 'Cancel', role: 'cancel' }
				]}
			>
				<swiftUI.Button label="Dialog" onPress={() => (asks = true)} modifiers={[buttonStyle('bordered')]} />
			</swiftUI.ConfirmationDialog>
			<swiftUI.Button label="Sheet" onPress={() => (sheet = true)} modifiers={[buttonStyle('bordered')]} />
			<swiftUI.Popover bind:isPresented={tip}>
				<swiftUI.Button label="Popover" onPress={() => (tip = true)} modifiers={[buttonStyle('bordered')]} />
				{#snippet content()}
					<swiftUI.Text modifiers={[padding({ all: 16 })]}>A popover, pointing at its button.</swiftUI.Text>
				{/snippet}
			</swiftUI.Popover>
		</swiftUI.HStack>
		<swiftUI.ContextMenu>
			<swiftUI.Text modifiers={[foregroundStyle('secondary')]}>{said} · press this long</swiftUI.Text>
			{#snippet menu()}
				<swiftUI.Button label="Copy" systemImage="doc.on.doc" onPress={() => (said = 'Copied from the menu')} />
				<swiftUI.Button label="Delete" systemImage="trash" role="destructive" onPress={() => (said = 'Deleted from the menu')} />
			{/snippet}
		</swiftUI.ContextMenu>

		<swiftUI.Text modifiers={[font({ style: 'headline' })]}>Choosing</swiftUI.Text>
		<swiftUI.Picker options={fruits} bind:selection={size} pickerStyle="segmented" />
		<swiftUI.HStack>
			<swiftUI.Text>Fruit</swiftUI.Text>
			<swiftUI.Spacer />
			<swiftUI.Picker label="Fruit" options={fruits} bind:selection={fruit} pickerStyle="menu" />
		</swiftUI.HStack>
		<swiftUI.DatePicker label="When" bind:value={when} />
		<swiftUI.ColorPicker label="Tint" bind:selection={tint} />
		<swiftUI.Stepper label={`Copies: ${count}`} bind:value={count} min={0} max={9} />
		<swiftUI.SecureField placeholder="Password" bind:text={secret} />
		<swiftUI.HStack spacing={16}>
			<swiftUI.Gauge value={count} max={9} label="Copies" currentValueLabel={String(count)} gaugeStyle="circular" />
			<swiftUI.Gauge value={count} max={9} label="Copies" gaugeStyle="linearCapacity" />
		</swiftUI.HStack>
		<swiftUI.Text modifiers={[foregroundStyle('secondary')]}>
			{size} · {fruit} · {new Date(when).toDateString()} · {tint} · {secret.length} typed
		</swiftUI.Text>
		<swiftUI.DisclosureGroup label="More about this" bind:isExpanded={more}>
			<swiftUI.Text>What a disclosure group hides until it is opened.</swiftUI.Text>
			<swiftUI.Link destination="https://developer.apple.com/swiftui/" label="SwiftUI" />
		</swiftUI.DisclosureGroup>

		<swiftUI.BottomSheet bind:isPresented={sheet} detents={['medium', 'large']} showDragIndicator>
			<swiftUI.VStack spacing={12} modifiers={[padding({ all: 24 })]}>
				<swiftUI.Text modifiers={[font({ style: 'title2' })]}>A bottom sheet</swiftUI.Text>
				<swiftUI.Text modifiers={[foregroundStyle('secondary')]}>Drag it up, or down to close it.</swiftUI.Text>
				<swiftUI.Button label="Close" onPress={() => (sheet = false)} modifiers={[buttonStyle('borderedProminent')]} />
			</swiftUI.VStack>
		</swiftUI.BottomSheet>
	</swiftUI.VStack>
</swiftUI.Host>

<!-- A list scrolls, so its host is given a height. -->
<swiftUI.Host style="height: 320px">
	<swiftUI.List>
		<swiftUI.Section title="Shopping" footer="Swipe a row to remove it.">
			{#each rows as row (row)}
				<swiftUI.SwipeActions>
					<swiftUI.Label title={row} systemImage="cart" />
					{#snippet actions()}
						<swiftUI.Button
							label="Remove"
							systemImage="trash"
							role="destructive"
							onPress={() => (rows = rows.filter((each) => each !== row))}
						/>
					{/snippet}
				</swiftUI.SwipeActions>
			{/each}
		</swiftUI.Section>
	</swiftUI.List>
</swiftUI.Host>
