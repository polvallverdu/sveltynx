<script lang="ts">
	import { ui } from '@sveltynx/kit/ui';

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

<ui.Host>
	<ui.Column spacing={14} alignment="start">
		<ui.Text textStyle={{ fontSize: 17, fontWeight: 600 }}>Universal, the rest</ui.Text>
		<ui.Picker label="Size" options={sizes} bind:value={size} />
		<ui.Picker label="Size" options={sizes} bind:value={fruit} variant="menu" />
		<ui.Slider bind:value={volume} />
		<ui.DateTimePicker label="When" mode="datetime" bind:value={when} />
		<ui.Collapsible label="More about this" bind:isExpanded={more}>
			<ui.Text>What it hides until it is opened.</ui.Text>
		</ui.Collapsible>
		<ui.Button label="Open a sheet" variant="outlined" onPress={() => (sheet = true)} />
		<ui.Menu
			label="Menu"
			items={[
				{ label: 'Copy', systemImage: 'doc.on.doc', icon: 'share', onPress: () => (said = 'Copied') },
				{ label: 'Delete', systemImage: 'trash', icon: 'delete', destructive: true, onPress: () => (said = 'Deleted') }
			]}
		/>
		<ui.Text>{size} · {fruit} · {Math.round(volume * 100)}% · {new Date(when).toDateString()} · {said}</ui.Text>
		<ui.BottomSheet bind:isPresented={sheet}>
			<ui.Column spacing={12}>
				<ui.Text textStyle={{ fontSize: 22, fontWeight: 600 }}>One sheet, three platforms</ui.Text>
				<ui.Button label="Close" onPress={() => (sheet = false)} />
			</ui.Column>
		</ui.BottomSheet>
	</ui.Column>
</ui.Host>
