<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';

	let open = $state(false);
</script>

<view class="p-4">
	<Button ontap={() => (open = true)}>Open the sheet</Button>
</view>

<Sheet bind:open title="Share">
	{#snippet children(close)}
		<view class="flex flex-col gap-2 pb-2">
			<text class="text-base text-muted-foreground">Anything can go in here.</text>
			<Button variant="outline" ontap={close}>Close</Button>
		</view>
	{/snippet}
</Sheet>
