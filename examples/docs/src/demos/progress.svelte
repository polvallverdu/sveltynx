<script lang="ts">
	import Progress from '#lib/components/ui/Progress.svelte';

	let sent = $state(60);
</script>

<view class="flex flex-col gap-4 p-4">
	<Progress value={sent} aria-label="Upload" />
	<Progress aria-label="Waiting for the server" />
	<text class="text-muted-foreground">{sent}% sent</text>
</view>
