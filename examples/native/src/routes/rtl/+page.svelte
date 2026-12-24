<script lang="ts">
	import { ScrollView, Text, View } from '@sveltynx/kit/components';

	const modes = ['', 'ltr', 'rtl', 'lynx-rtl'];
	const ar = 'مرحبا بالعالم، هذا نص عربي طويل بما يكفي ليملأ أكثر من سطر واحد على الشاشة.';
</script>
<ScrollView class="h-full">
	<View class="p-4 pt-12 flex flex-col">
		{#each modes as mode (mode)}
			<View style={mode ? `direction: ${mode}` : ''} class="mb-3 border border-border p-1 flex flex-col">
				<Text>direction: {mode || '(none)'}</Text>
				<Text>{ar}</Text>
				<Text>Hello, world. This is a longer English text that fills more than a line of it.</Text>
				<View class="flex flex-row gap-2">
					<View class="h-6 w-6 bg-red-500" /><View class="h-6 w-6 bg-green-500 ml-4" /><View class="h-6 w-6 bg-blue-500" style="margin-inline-start: 32px" />
				</View>
				<View class="h-6 w-full relative"><View class="absolute h-6 w-6 left-0 bg-red-500" /><View class="absolute h-6 w-6 bg-blue-500" style="inset-inline-end: 0px" /></View>
				<input placeholder="اسم" class="h-8 bg-muted" />
			</View>
		{/each}
	</View>
</ScrollView>
