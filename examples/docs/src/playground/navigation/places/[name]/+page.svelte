<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Button, Header, Text, View } from '@sveltynx/kit/components';

	let liked = $state(false);
</script>

<View class="flex h-full flex-col">
	<Header title={page.params.name ?? ''} back="/" />
	<View class="flex flex-col gap-3 p-4">
		<Text class="text-base text-muted-foreground">This screen is {page.url.pathname}</Text>
		<Button variant={liked ? 'secondary' : 'default'} ontap={() => (liked = !liked)}>
			{liked ? 'Liked' : 'Like'}
		</Button>
		<Button variant="outline" ontap={() => goto('/places/Porto')}>Open Porto on top</Button>
		<Button variant="ghost" ontap={() => history.back()}>Go back</Button>
	</View>
</View>
