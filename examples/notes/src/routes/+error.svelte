<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/components/ui/Button.svelte';
	import Header from '#lib/components/ui/Header.svelte';
</script>

<Header title={page.status === 404 ? 'Not here' : 'It did not work'} back="/" />
<view class="flex flex-col gap-4 p-4">
	<text class="text-base text-muted-foreground">{page.error?.message}</text>
	<Button variant="outline" ontap={() => location.reload()}>Try again</Button>
</view>
