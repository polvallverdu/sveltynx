<script lang="ts">
	import { Header, Text, View } from '@sveltynx/kit/components';
	import Label from '../Label.svelte';
	import { loadedAt } from '../state.ts';
</script>

<View class="flex h-full flex-col">
	<Header title="Second screen" back="/hot-reload" />
	<View class="flex flex-col gap-3 p-4">
		<Text class="text-sm text-muted-foreground">Loaded at {loadedAt}</Text>
		<Label from={loadedAt} />
	</View>
</View>
