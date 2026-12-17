<script lang="ts">
	import { BottomSheet, Button, Collapsible, Column, DateTimePicker, Host, Menu, Picker, Slider, Text } from '@sveltynx/kit/ui';

	// One file for every platform: SwiftUI on iOS, Material 3 on Android, HTML on the website.
	const sizes = [
		{ value: 'small', label: 'Small' },
		{ value: 'medium', label: 'Medium' },
		{ value: 'large', label: 'Large' }
	];

	let size = $state('medium');
	let fruit = $state('small');
	let volume = $state(0.4);
	let when = $state(Date.now());
	let sheet = $state(false);
	let more = $state(false);
	let said = $state('Nothing yet');
</script>

<Host>
	<Column spacing={14} alignment="start">
		<Text textStyle={{ fontSize: 17, fontWeight: 600 }}>Universal, the rest</Text>
		<Picker label="Size" options={sizes} bind:value={size} />
		<Picker label="Size" options={sizes} bind:value={fruit} variant="menu" />
		<Slider bind:value={volume} />
		<DateTimePicker label="When" mode="datetime" bind:value={when} />
		<Collapsible label="More about this" bind:isExpanded={more}>
			<Text>What it hides until it is opened.</Text>
		</Collapsible>
		<Button label="Open a sheet" variant="outlined" onPress={() => (sheet = true)} />
		<Menu
			label="Menu"
			items={[
				{ label: 'Copy', systemImage: 'doc.on.doc', icon: 'share', onPress: () => (said = 'Copied') },
				{ label: 'Delete', systemImage: 'trash', icon: 'delete', destructive: true, onPress: () => (said = 'Deleted') }
			]}
		/>
		<Text>{size} · {fruit} · {Math.round(volume * 100)}% · {new Date(when).toDateString()} · {said}</Text>
		<BottomSheet bind:isPresented={sheet}>
			<Column spacing={12}>
				<Text textStyle={{ fontSize: 22, fontWeight: 600 }}>One sheet, three platforms</Text>
				<Button label="Close" onPress={() => (sheet = false)} />
			</Column>
		</BottomSheet>
	</Column>
</Host>
