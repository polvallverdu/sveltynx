<!-- It opens when what it awaits is there. Until then the screen before it stays. -->
<script lang="ts">
	import { Header, Text, View } from '@sveltynx/kit/components';
	import { answer, opened } from '#lib/async.ts';

	const word = await answer('here', 600);
	$effect(() => {
		opened.slow = Date.now();
	});
</script>

<View class="flex h-full flex-col">
	<Header title="Slow" back="/async" />
	<Text class="p-4 text-foreground">What it waited for is {word}</Text>
</View>
