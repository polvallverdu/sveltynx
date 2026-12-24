<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
</script>

<View class="flex flex-col gap-2 p-4">
	<Text class="text-lg font-bold text-foreground" maxLines={1}>
		A title that is much too long to fit on one line of a small phone
	</Text>
	<Text class="text-sm text-muted-foreground" selectable>The user can select this.</Text>
</View>
