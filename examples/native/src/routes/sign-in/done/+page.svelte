<!-- Where a website's login comes back to, in its small window. An app never shows it. -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { maybeCompleteAuthSession } from '@sveltynx/web-browser';

	$effect(() => {
		const { message } = maybeCompleteAuthSession();
		console.info(`CHECK NOTE sign-in: ${message}`);
	});
</script>

<View class="p-4"><Text>You can close this window.</Text></View>
