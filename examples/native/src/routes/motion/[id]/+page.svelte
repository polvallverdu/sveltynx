<script lang="ts">
	import { Image, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { trips } from '#lib/trips.ts';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
	const trip = $derived(trips.find(({ id }) => id === params.id) ?? trips[0]!);
</script>

<ScrollView class="h-full bg-background" style="view-transition-name: trip-{trip.id}">
	<Image src={trip.photo} alt="" class="h-72 w-full" />
	<View class="flex flex-col gap-4 p-6">
		<Text class="text-3xl font-bold">{trip.title}</Text>
		<Text class="text-base text-muted-foreground">{trip.place}</Text>
		<Text class="text-base">We left before sunrise. The road followed the coast for hours, and there was nobody else on it.</Text>
		<Text class="text-base">By noon the clouds had gone, and we could see the islands one behind the other, each a little paler.</Text>
	</View>
</ScrollView>
