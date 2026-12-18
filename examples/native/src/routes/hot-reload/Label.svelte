<!-- Change the text and save while `sveltynx dev` runs: only this component is made again. -->
<script lang="ts">
	import { onMount } from 'svelte';

	let { from }: { from: string } = $props();
	const version = 'first';

	onMount(() => console.info(`CHECK NOTE hot-reload: label ${version}, page from ${from}`));
</script>

<text class="text-lg text-foreground">Label: {version}</text>
