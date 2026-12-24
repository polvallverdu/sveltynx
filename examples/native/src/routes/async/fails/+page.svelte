<!-- What it awaits is rejected, so the error page takes its place. -->
<script lang="ts">
	import { error } from '@sveltejs/kit';
	import { Text } from '@sveltynx/kit/components';
	import { answer } from '#lib/async.ts';

	const word = await answer('').then(() => error(410, 'It is gone'));
</script>

<Text>{word}</Text>
