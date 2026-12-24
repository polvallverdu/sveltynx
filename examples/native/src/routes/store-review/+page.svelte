<script lang="ts">
	import * as StoreReview from '@sveltynx/store-review';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal } from '#lib/checks.ts';

	const isAndroid = device.platform === 'android';
	let said = $state('');
	const note = (text: string) => {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	};
	const checks = {
		'knows if the store can ask': async () => {
			const available = await StoreReview.isAvailableAsync();
			note(`available ${available}`);
			equal(typeof available, 'boolean');
			equal(await StoreReview.hasAction(), available || StoreReview.storeUrl() !== null);
		},
		'knows the address in the store from the config': () =>
			equal(
				StoreReview.storeUrl(),
				isAndroid ? 'https://play.google.com/store/apps/details?id=dev.sveltynx.modules' : null
			)
	};
</script>

<Checks title="store-review" {checks}>
	<Button
		variant="outline"
		ontap={() => StoreReview.requestReview().then(() => note('review asked'), (error) => note(`review failed: ${error}`))}
	>
		Ask for a review
	</Button>
	<Text class="text-foreground">{said}</Text>
</Checks>
