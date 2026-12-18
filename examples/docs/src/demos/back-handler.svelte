<script lang="ts">
	import { BackHandler } from '@sveltynx/kit/components';
	import Button from '#lib/components/ui/Button.svelte';

	let editing = $state(true);
</script>

<view class="flex flex-col gap-3 p-4">
	{#if editing}
		<BackHandler onback={() => (editing = false)} />
		<text class="text-foreground">Press back to stop editing. Back leaves the screen after that.</text>
	{:else}
		<Button ontap={() => (editing = true)}>Edit again</Button>
	{/if}
</view>
