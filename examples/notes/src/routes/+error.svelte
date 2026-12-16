<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/components/ui/Button.svelte';
	import Header from '#lib/components/ui/Header.svelte';
</script>

<view class="flex h-full flex-col">
	<Header title={page.status === 404 ? 'Not here' : 'It did not work'} back="/" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<view class="flex flex-col gap-4 p-4">
			<text class="text-base text-muted-foreground">{page.error?.message}</text>
			<Button variant="outline" ontap={() => location.reload()}>Try again</Button>
		</view>
	</scroll-view>
</view>
