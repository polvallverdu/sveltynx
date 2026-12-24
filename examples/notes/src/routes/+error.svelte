<script lang="ts">
	import { page } from '$app/state';
	import { Button, Header, Text, View } from '@sveltynx/kit/components';
</script>

<View class="flex h-full flex-col">
	<Header title={page.status === 404 ? 'Not here' : 'That did not work'} back="/" />
	<View class="flex flex-1 flex-row">
		<View class="w-16 shrink-0 border-r border-margin"></View>
		<View class="flex flex-1 flex-col items-start gap-4 px-4 pt-6">
			<Text class="text-lg text-foreground">
				{page.status === 503 ? 'There is no connection, and this page was not open before.' : page.error?.message}
			</Text>
			<Button variant="outline" ontap={() => location.reload()}>Try again</Button>
		</View>
	</View>
</View>
