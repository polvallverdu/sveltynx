<script lang="ts">
	import { page } from '$app/state';
	import { Button, Header, ScrollView, Text, View } from '@sveltynx/kit/components';
</script>

<View class="flex h-full flex-col">
	<Header title={page.status === 404 ? 'Not here' : 'It did not work'} back="/" />
	<ScrollView class="flex-1">
		<View class="flex flex-col gap-4 p-4">
			<Text class="text-base text-muted-foreground">{page.error?.message}</Text>
			<Button variant="outline" ontap={() => location.reload()}>Try again</Button>
		</View>
	</ScrollView>
</View>
