<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';

	let taps = $state(0);
	let held = $state(false);
	let query = $state('');
	let sent = $state('');
</script>

<View class="flex flex-col gap-4 p-4">
	<View class="rounded-lg bg-secondary p-4" ontap={() => taps++} onlongpress={() => (held = true)}>
		<Text class="text-foreground">Tapped {taps} times{held ? ', and held once' : ''}</Text>
	</View>
	<input bind:value={query} placeholder="Search" onconfirm={() => (sent = query)} />
	<Text class="text-muted-foreground">Sent: {sent}</Text>
</View>
