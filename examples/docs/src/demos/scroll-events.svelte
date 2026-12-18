<script lang="ts">
	let top = $state(0);
</script>

<view class="flex h-full flex-col">
	<text class="p-4 text-foreground">Scrolled {Math.round(top)}</text>
	<scroll-view
		scroll-orientation="vertical"
		class="flex-1"
		onscroll={(event) => (top = event.detail.scrollTop)}
	>
		{#each Array.from({ length: 40 }, (_, index) => index) as index (index)}
			<text class="px-4 py-3 text-foreground">Row {index + 1}</text>
		{/each}
	</scroll-view>
</view>
