<script lang="ts">
	import { Button, Text, View } from '@sveltynx/kit/components';
	import Sheet from '#lib/components/ui/Sheet.svelte';

	let open = $state(false);
</script>

<View class="p-4">
	<Button ontap={() => (open = true)}>Open the sheet</Button>
</View>

<Sheet bind:open title="Share">
	{#snippet children(close)}
		<View class="flex flex-col gap-2 pb-2">
			<Text class="text-base text-muted-foreground">Anything can go in here.</Text>
			<Button variant="outline" ontap={close}>Close</Button>
		</View>
	{/snippet}
</Sheet>
