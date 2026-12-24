<script lang="ts">
	import { Header, View } from '@sveltynx/kit/components';
	import { MapView } from '@sveltynx/maps';

	const places = [
		{ id: 'park', title: 'Park Güell', coordinates: { latitude: 41.4145, longitude: 2.1527 } },
		{ id: 'beach', title: 'Barceloneta', coordinates: { latitude: 41.3784, longitude: 2.1925 } }
	];
	let chosen = $state('Map');
</script>

<View class="flex h-full flex-col">
	<Header title={chosen} back="/" />
	<MapView
		class="flex-1"
		cameraPosition={{ fit: places.map((place) => place.coordinates) }}
		markers={places}
		onmarkerclick={(place) => (chosen = place.title ?? 'Map')}
	/>
</View>
