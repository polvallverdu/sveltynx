<script lang="ts">
	import Header from '#lib/components/ui/Header.svelte';
</script>

<view class="flex h-full flex-col">
	<Header title="About" back="/" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<text class="p-4 text-base text-muted-foreground">
			This is a native screen. Swipe from the edge or press back to leave it.
		</text>
	</scroll-view>
</view>
