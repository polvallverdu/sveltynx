<script lang="ts">
	import Header from '#lib/components/ui/Header.svelte';
</script>

<view class="flex h-full flex-col">
	<Header title="Settings" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<view class="flex flex-col gap-4 p-4">
			<text class="text-foreground">Everything that may not fit goes in here.</text>
		</view>
	</scroll-view>
</view>
