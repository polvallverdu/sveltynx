<script lang="ts">
	import { enhance } from '$app/forms';
	import { Button, Header, ScrollView, Text, View } from '@sveltynx/kit/components';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<View class="screen">
	<Header title="Account" back="/" />
	<ScrollView class="fill">
		<View class="content">
			<Text class="text">You are signed in as {data.user.name}.</Text>
			<form method="POST" action="?/signOut" use:enhance>
				<Button type="submit" variant="outline">Sign out</Button>
			</form>
		</View>
	</ScrollView>
</View>
