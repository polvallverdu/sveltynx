<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';

	let asking = $state(false);
</script>

<view class="p-4">
	<Button variant="destructive" ontap={() => (asking = true)}>Delete note</Button>
</view>

<Dialog bind:open={asking} title="Delete this note?" description="It cannot be brought back.">
	{#snippet actions(close)}
		<Button variant="ghost" ontap={close}>Keep it</Button>
		<Button variant="destructive" ontap={close}>Delete</Button>
	{/snippet}
</Dialog>
