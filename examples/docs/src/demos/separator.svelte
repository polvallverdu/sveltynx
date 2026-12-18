<script lang="ts">
	import Separator from '#lib/components/ui/Separator.svelte';
</script>

<view class="flex flex-col gap-3 p-4">
	<text class="text-foreground">Above</text>
	<Separator />
	<view class="flex h-6 flex-row items-center gap-3">
		<text class="text-foreground">Left</text>
		<Separator orientation="vertical" />
		<text class="text-foreground">Right</text>
	</view>
</view>
