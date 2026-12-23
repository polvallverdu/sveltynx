<script lang="ts">
	import { page } from '$app/state';
	import Header from '#lib/components/ui/Header.svelte';
</script>

<view class="flex h-full flex-col">
	<Header title={page.status === 404 ? 'Off the trail' : 'That did not work'} back="/" />
	<text class="px-5 pt-4 text-lg text-muted-foreground">{page.error?.message}</text>
</view>
