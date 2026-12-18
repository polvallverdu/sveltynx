<script lang="ts">
	import Switch from '#lib/components/ui/Switch.svelte';

	let pinned = $state(true);
	let reply = $state(false);
</script>

<view class="flex flex-col gap-2 p-4">
	<Switch label="Keep at the top" bind:checked={pinned} />
	<Switch label="You may write back" bind:checked={reply} onchange={(checked) => console.log(checked)} />
	<Switch label="Not available" disabled />
</view>
