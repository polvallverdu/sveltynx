<script lang="ts">
	import Textarea from '#lib/components/ui/Textarea.svelte';

	let body = $state('');
</script>

<view class="flex flex-col gap-4 p-4">
	<Textarea name="body" label="Note" bind:value={body} placeholder="Write here" />
	<Textarea label="Message" error="Write a message" />
</view>
