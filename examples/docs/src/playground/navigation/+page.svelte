<script lang="ts">
	import { Header, ScrollView, Text, View } from '@sveltynx/kit/components';

	const places = ['Lisbon', 'Oslo', 'Kyoto', 'Quito', 'Hobart', 'Dakar', 'Tromsø', 'Cusco', 'Riga'];
	let visits = $state(0);
</script>

<!-- Two files in one text. The line above each says where it is in an app. -->
<View class="flex h-full flex-col">
	<Header title="Places" />
	<ScrollView class="flex-1">
		<Text class="px-4 pb-3 text-sm text-muted-foreground">
			Opened {visits} times. This screen stays, with its scroll.
		</Text>
		{#each places as place (place)}
			<a
				href="/places/{encodeURIComponent(place)}"
				class="border-b border-border px-4 py-4 active:bg-accent"
				ontap={() => visits++}
			>
				<Text class="text-base font-medium text-foreground">{place}</Text>
			</a>
		{/each}
	</ScrollView>
</View>
