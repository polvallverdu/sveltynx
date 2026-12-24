<script lang="ts">
	import { Button, Header, ScrollView, Text, View } from '@sveltynx/kit/components';

	let count = $state(0);
</script>

<View class="screen">
	<Header title="__NAME__" />
	<ScrollView class="fill">
		<View class="content">
			<Text class="text quiet">Change src/routes/+page.svelte and save.</Text>
			<Button ontap={() => count++}>Tapped {count} times</Button>
			<Button variant="outline" href="/notes">Notes on this phone</Button> <!--? sqlite -->
			<Button variant="outline" href="/map">Map</Button> <!--? map -->
			<Button variant="outline" href="/reminder">Reminder</Button> <!--? notifications -->
			<Button variant="outline" href="/account">Account</Button> <!--? sign-in -->
		</View>
	</ScrollView>
</View>
