<script lang="ts">
	import { page } from '$app/state';
	import { Header, Text, View } from '@sveltynx/kit/components';
</script>

<View class="flex h-full flex-col">
	<Header title={page.status === 404 ? 'Off the trail' : 'That did not work'} back="/" />
	<Text class="px-5 pt-4 text-lg text-muted-foreground">{page.error?.message}</Text>
</View>
