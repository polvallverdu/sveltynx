<script lang="ts">
	import {
		type CameraMoveEvent,
		type Coordinates,
		GoogleMaps,
		MapView,
		type Marker,
		getPermissionsAsync
	} from '@sveltynx/maps';
	import { Button, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import { equal, reportCheck, waitFor } from '#lib/checks.ts';

	const BARCELONA = { latitude: 41.3874, longitude: 2.1686 };
	const SAGRADA = { latitude: 41.4036, longitude: 2.1744 };

	let map = $state.raw<MapView>();
	let isLoaded = false;
	let moves: CameraMoveEvent[] = [];
	let taps = $state<string[]>([]);
	let dark = $state(false);
	let camera = $state.raw({ coordinates: BARCELONA, zoom: 12 });
	let markers = $state.raw<Marker[]>([
		{ id: 'center', coordinates: BARCELONA, title: 'Barcelona' },
		{ id: 'sagrada', coordinates: SAGRADA, title: 'Sagrada Família', tintColor: '#16a34a' }
	]);

	const near = (a: Coordinates | undefined, b: Coordinates) =>
		Math.abs((a?.latitude ?? 0) - (b.latitude ?? 0)) < 0.001 &&
		Math.abs((a?.longitude ?? 0) - (b.longitude ?? 0)) < 0.001;
	const last = () => moves[moves.length - 1];
	const tapped = (what: string) => {
		taps = [...taps, what];
		reportCheck(`CHECK NOTE maps tap ${what}`);
	};

	const checks = {
		'loads': async () => {
			await waitFor('the map', () => isLoaded, 20000);
		},
		'moves the camera, with Google zoom levels': async () => {
			moves = [];
			const start = Date.now();
			await map?.setCameraPosition({ coordinates: SAGRADA, zoom: 15, duration: 400 });
			await waitFor('the move', () => near(last()?.coordinates, SAGRADA) && Math.abs((last()?.zoom ?? 0) - 15) < 0.01);
			const count = moves.length;
			reportCheck(`CHECK NOTE maps: ${count} camera events for a 400 ms move, latitudeDelta ${last()?.latitudeDelta.toFixed(4)}`);
			// At most 10 a second, and the first and the last. A busy computer takes longer than 400 ms.
			equal(count <= (Date.now() - start) / 100 + 3, true);
		},
		'follows a new cameraPosition': async () => {
			moves = [];
			camera = { coordinates: BARCELONA, zoom: 13 };
			await waitFor('the move', () => near(last()?.coordinates, BARCELONA) && Math.abs((last()?.zoom ?? 0) - 13) < 0.01);
		},
		'moves to a marker it selects': async () => {
			moves = [];
			await map?.selectMarker('sagrada', { zoom: 14 });
			await waitFor('the move', () => near(last()?.coordinates, SAGRADA));
		},
		'changes markers and turns dark': async () => {
			markers = [...markers, { id: 'port', coordinates: { latitude: 41.3758, longitude: 2.1774 }, title: 'Port' }];
			dark = true;
			moves = [];
			await map?.setCameraPosition({ coordinates: BARCELONA, zoom: 12 });
			await waitFor('the move', () => near(last()?.coordinates, BARCELONA));
		},
		'knows the location permission': async () => {
			const { status } = await getPermissionsAsync();
			equal(['granted', 'denied', 'undetermined'].includes(status), true);
		},
		"has Expo's names": () => {
			equal(GoogleMaps.View === MapView, true);
		}
	};
</script>

<Checks title="maps" {checks}>
	<MapView
		bind:this={map}
		class="h-80 w-full rounded-xl"
		cameraPosition={camera}
		{markers}
		polylines={[{ id: 'route', coordinates: [BARCELONA, SAGRADA], color: '#2563eb', width: 4 }]}
		polygons={[
			{
				id: 'park',
				coordinates: [
					{ latitude: 41.3905, longitude: 2.1855 },
					{ latitude: 41.3905, longitude: 2.1905 },
					{ latitude: 41.387, longitude: 2.1905 },
					{ latitude: 41.387, longitude: 2.1855 }
				],
				color: 'rgba(22, 163, 74, 0.4)',
				lineColor: '#16a34a'
			}
		]}
		circles={[{ id: 'zone', center: { latitude: 41.38, longitude: 2.16 }, radius: 400, color: 'rgba(239, 68, 68, 0.3)' }]}
		colorScheme={dark ? 'DARK' : 'AUTOMATIC'}
		uiSettings={{ compassEnabled: true }}
		onmaploaded={() => {
			isLoaded = true;
			reportCheck('CHECK NOTE maps loaded');
		}}
		oncameramove={(event) => moves.push(event)}
		onmarkerclick={(marker) => tapped(`marker ${marker.id}`)}
		onpolylineclick={(line) => tapped(`polyline ${line.id}`)}
		onpolygonclick={(polygon) => tapped(`polygon ${polygon.id}`)}
		oncircleclick={(circle) => tapped(`circle ${circle.id}`)}
		onmapclick={({ coordinates }) => tapped(`map ${coordinates.latitude?.toFixed(3)},${coordinates.longitude?.toFixed(3)}`)}
		onmaplongclick={() => tapped('long')}
	/>
	<Text>{taps.slice(-3).join(' · ') || 'Tap the map, a marker or a shape'}</Text>
	<Button variant="outline" ontap={() => (dark = !dark)}>Light or dark</Button>
	<Button variant="outline" href="/maps/scroll">A page that scrolls, with maps</Button>
</Checks>
