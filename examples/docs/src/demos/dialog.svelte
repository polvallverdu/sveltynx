<script lang="ts">
	import { Button, View } from '@sveltynx/kit/components';
	import Dialog from '#lib/components/ui/Dialog.svelte';

	let asking = $state(false);
</script>

<View class="p-4">
	<Button variant="destructive" ontap={() => (asking = true)}>Delete note</Button>
</View>

<Dialog bind:open={asking} title="Delete this note?" description="It cannot be brought back.">
	{#snippet actions(close)}
		<Button variant="ghost" ontap={close}>Keep it</Button>
		<Button variant="destructive" ontap={close}>Delete</Button>
	{/snippet}
</Dialog>
