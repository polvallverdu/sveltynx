<script lang="ts">
	import { Header, ScrollView, Text, View } from '@sveltynx/kit/components';
</script>

<View class="screen">
	<Header title="About" back="/" />
	<ScrollView class="fill">
		<View class="content">
			<Text class="text quiet">
				This is a native screen. Swipe from the edge or press back to leave it.
			</Text>
		</View>
	</ScrollView>
</View>
