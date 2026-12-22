<view class="relative h-full">
	<view class="clock absolute left-0 right-0 top-0 z-10 bg-background"></view>
	<a href="/" class="back absolute left-4 z-10 rounded-full border border-border bg-background px-4 py-2">
		<text class="text-foreground">Back</text>
	</a>
	<scroll-view scroll-orientation="vertical" class="h-full">
		<!-- A photo or a map goes here. -->
		<view class="h-64 bg-primary"></view>
		{#each Array.from({ length: 20 }, (_, index) => index) as index (index)}
			<text class="px-4 py-3 text-foreground">Row {index + 1}</text>
		{/each}
	</scroll-view>
</view>

<style>
	.clock {
		height: var(--safe-top);
	}
	.back {
		top: calc(var(--safe-top) + 12px);
	}
</style>
