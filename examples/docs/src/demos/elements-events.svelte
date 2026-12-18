<script lang="ts">
	let taps = $state(0);
	let held = $state(false);
	let query = $state('');
	let sent = $state('');
</script>

<view class="flex flex-col gap-4 p-4">
	<view class="rounded-lg bg-secondary p-4" ontap={() => taps++} onlongpress={() => (held = true)}>
		<text class="text-foreground">Tapped {taps} times{held ? ', and held once' : ''}</text>
	</view>
	<input bind:value={query} placeholder="Search" onconfirm={() => (sent = query)} />
	<text class="text-muted-foreground">Sent: {sent}</text>
</view>
