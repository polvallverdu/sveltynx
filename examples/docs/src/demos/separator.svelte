<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import Separator from '#lib/components/ui/Separator.svelte';
</script>

<View class="flex flex-col gap-3 p-4">
	<Text class="text-foreground">Above</Text>
	<Separator />
	<View class="flex h-6 flex-row items-center gap-3">
		<Text class="text-foreground">Left</Text>
		<Separator orientation="vertical" />
		<Text class="text-foreground">Right</Text>
	</View>
</View>
