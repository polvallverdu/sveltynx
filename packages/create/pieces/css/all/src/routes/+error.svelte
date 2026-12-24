<script lang="ts">
	import { page } from '$app/state';
	import { Button, Header, ScrollView, Text, View } from '@sveltynx/kit/components';
</script>

<View class="screen">
	<Header title={page.status === 404 ? 'Not here' : 'It did not work'} back="/" />
	<ScrollView class="fill">
		<View class="content">
			<Text class="text quiet">{page.error?.message}</Text>
			<Button variant="outline" ontap={() => location.reload()}>Try again</Button>
		</View>
	</ScrollView>
</View>
