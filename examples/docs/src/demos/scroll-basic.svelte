<script lang="ts">
	import { Header, ScrollView, Text, View } from '@sveltynx/kit/components';
</script>

<View class="flex h-full flex-col">
	<Header title="Settings" />
	<ScrollView class="flex-1">
		<View class="flex flex-col gap-4 p-4">
			<Text class="text-foreground">Everything that may not fit goes in here.</Text>
		</View>
	</ScrollView>
</View>
