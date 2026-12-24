<script lang="ts">
	import { Header, ScrollView, Text, View } from '@sveltynx/kit/components';
</script>

<View class="flex h-full flex-col">
	<Header title="About" back="/" />
	<ScrollView class="flex-1">
		<Text class="p-4 text-base text-muted-foreground">
			This is a native screen. Swipe from the edge or press back to leave it.
		</Text>
	</ScrollView>
</View>
