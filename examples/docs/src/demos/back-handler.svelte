<script lang="ts">
	import { BackHandler, Button, Text, View } from '@sveltynx/kit/components';

	let editing = $state(true);
</script>

<View class="flex flex-col gap-3 p-4">
	{#if editing}
		<BackHandler onback={() => (editing = false)} />
		<Text class="text-foreground">Press back to stop editing. Back leaves the screen after that.</Text>
	{:else}
		<Button ontap={() => (editing = true)}>Edit again</Button>
	{/if}
</View>
