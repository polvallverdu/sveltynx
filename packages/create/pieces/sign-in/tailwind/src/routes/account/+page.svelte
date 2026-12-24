<script lang="ts">
	import { enhance } from '$app/forms';
	import { Button, Header, ScrollView, Text, View } from '@sveltynx/kit/components';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<View class="flex h-full flex-col">
	<Header title="Account" back="/" />
	<ScrollView class="flex-1">
		<View class="flex flex-col gap-4 p-4">
			<Text class="text-base text-foreground">You are signed in as {data.user.name}.</Text>
			<form method="POST" action="?/signOut" use:enhance>
				<Button type="submit" variant="outline">Sign out</Button>
			</form>
		</View>
	</ScrollView>
</View>
