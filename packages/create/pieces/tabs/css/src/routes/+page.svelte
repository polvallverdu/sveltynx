<script lang="ts">
	import { Button, Header, ScrollView, View } from '@sveltynx/kit/components';
	import Card from '#lib/components/ui/Card.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let count = $state(0);
</script>

<View class="screen">
	<Header title="Home" />
	<ScrollView class="fill">
		<View class="content">
			<Card title={data.greeting} description="Change src/routes/+page.svelte and save.">
				<Button ontap={() => count++}>Tapped {count} times</Button>
			</Card>
			<Button variant="outline" href="/about">Open a screen</Button>
			<Button variant="outline" href="/notes">Notes on this phone</Button> <!--? sqlite -->
			<Button variant="outline" href="/map">Map</Button> <!--? map -->
			<Button variant="outline" href="/reminder">Reminder</Button> <!--? notifications -->
			<Button variant="outline" href="/account">Account</Button> <!--? sign-in -->
		</View>
	</ScrollView>
</View>
