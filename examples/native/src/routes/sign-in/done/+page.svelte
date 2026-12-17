<!-- Where a website's login comes back to, in its small window. An app never shows it. -->
<script lang="ts">
	import { maybeCompleteAuthSession } from '@sveltynx/web-browser';

	$effect(() => {
		const { message } = maybeCompleteAuthSession();
		console.info(`CHECK NOTE sign-in: ${message}`);
	});
</script>

<view class="p-4"><text>You can close this window.</text></view>
