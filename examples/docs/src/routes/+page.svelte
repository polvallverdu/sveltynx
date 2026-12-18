<script lang="ts">
	import { resolve } from '$app/paths';
	import { names } from '#lib/demos.ts';
</script>

<view class="flex flex-col gap-2 p-4">
	<text class="text-lg font-semibold text-foreground">The docs' live examples</text>
	{#each names as name (name)}
		<a href={resolve('/[name]', { name })} class="text-primary">{name}</a>
	{/each}
</view>
