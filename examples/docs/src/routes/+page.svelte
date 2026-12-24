<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { resolve } from '$app/paths';
	import { names } from '#lib/demos.ts';
</script>

<View class="flex flex-col gap-2 p-4">
	<Text class="text-lg font-semibold text-foreground">The docs' live examples</Text>
	{#each names as name (name)}
		<a href={resolve('/[name]', { name })} class="text-primary">{name}</a>
	{/each}
</View>
