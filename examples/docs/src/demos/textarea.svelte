<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import Textarea from '#lib/components/ui/Textarea.svelte';

	let body = $state('');
</script>

<View class="flex flex-col gap-4 p-4">
	<Textarea name="body" label="Note" bind:value={body} placeholder="Write here" />
	<Textarea label="Message" error="Write a message" />
</View>
