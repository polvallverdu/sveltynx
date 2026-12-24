<script lang="ts">
	import { Header, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';

	const trips = [
		{ name: 'Lisbon', days: 4, plan: ['Tram 28 to Graça', 'Tiles at the museum', 'Boat to Cacilhas'] },
		{ name: 'Oslo', days: 3, plan: ['Walk on the opera roof', 'Ferry to the islands', 'Sauna'] },
		{ name: 'Kyoto', days: 6, plan: ['Bamboo at sunrise', 'Tea in Uji', 'Train to Nara'] },
		{ name: 'Quito', days: 5, plan: ['Old town', 'Cable car to Pichincha', 'Market in Otavalo'] },
		{ name: 'Dakar', days: 4, plan: ['Island of Gorée', 'Pink lake', 'Music at night'] }
	];

	let open = $state<number>();
	let done = $state<Record<string, boolean>>({});

	const isWide = $derived(device.window.width >= 700);
	// Beside the list there is always a trip. In one column the list comes first.
	const shown = $derived(open ?? (isWide ? 0 : undefined));
	const trip = $derived(shown === undefined ? undefined : trips[shown]);
</script>

<!--
	Choose Phone, Tablet and Desktop next to the result. `device.window` says how wide the
	window is, on a phone, a tablet and the website, and the page shows one column or two. What you opened and ticked stays.
-->
<View class="flex h-full flex-row bg-background">
	{#if isWide || !trip}
		<View
			class="flex flex-col {isWide ? 'border-r border-border' : 'flex-1'}"
			style={isWide ? 'width: 320px' : ''}
		>
			<Header title="Trips" />
			<ScrollView class="flex-1">
				{#each trips as { name, days }, index (name)}
					<View
						class="border-b border-border px-4 py-4 {isWide && index === shown
							? 'bg-accent'
							: ''} active:bg-accent"
						ontap={() => (open = index)}
					>
						<Text class="text-base font-medium text-foreground">{name}</Text>
						<Text class="text-sm text-muted-foreground">{days} days</Text>
					</View>
				{/each}
			</ScrollView>
		</View>
	{/if}
	{#if trip}
		<View class="flex flex-1 flex-col">
			<Header title={trip.name} />
			<ScrollView class="flex-1">
				<View class="flex flex-col gap-3 p-4">
					{#if !isWide}
						<View class="py-2" ontap={() => (open = undefined)}>
							<Text class="text-base text-primary">All trips</Text>
						</View>
					{/if}
					{#each trip.plan as step (step)}
						<View
							class="flex flex-row items-center gap-3 rounded-xl border border-border bg-card p-4"
							ontap={() => (done[step] = !done[step])}
						>
							<View class="h-5 w-5 rounded-full border-2 border-primary {done[step] ? 'bg-primary' : ''}" />
							<Text class="flex-1 text-base text-card-foreground">{step}</Text>
						</View>
					{/each}
				</View>
			</ScrollView>
		</View>
	{/if}
</View>
