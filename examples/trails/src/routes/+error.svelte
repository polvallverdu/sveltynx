<script lang="ts">
	import { page } from '$app/state';
	import BackButton from '#lib/components/BackButton.svelte';
</script>

<view class="flex h-full flex-col gap-6 p-4">
	<BackButton class="-ml-3 mt-0" />
	<view class="flex flex-col gap-1 px-1">
		<text role="heading" aria-level="1" class="font-sign text-[34px] leading-10 text-foreground">
			{page.status === 404 ? 'Off the trail' : 'That did not work'}
		</text>
		<text class="text-lg text-muted-foreground">{page.error?.message}</text>
	</view>
</view>
