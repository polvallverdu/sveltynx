<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Button from '#lib/components/ui/Button.svelte';
	import Header from '#lib/components/ui/Header.svelte';

	let liked = $state(false);
</script>

<view class="flex h-full flex-col">
	<Header title={page.params.name ?? ''} back="/" />
	<view class="flex flex-col gap-3 p-4">
		<text class="text-base text-muted-foreground">This screen is {page.url.pathname}</text>
		<Button variant={liked ? 'secondary' : 'default'} ontap={() => (liked = !liked)}>
			{liked ? 'Liked' : 'Like'}
		</Button>
		<Button variant="outline" ontap={() => goto('/places/Porto')}>Open Porto on top</Button>
		<Button variant="ghost" ontap={() => history.back()}>Go back</Button>
	</view>
</view>
