<!-- A map with a route on it: a yellow line with a dark edge, as trail signs are painted. -->
<script lang="ts">
	import { type ContentPadding, type Coordinates, MapView, type Marker } from '@sveltynx/maps';
	import type { Photo, Point } from '#lib/hike.ts';
	import end from './end.png';
	import here from './here.png';
	import photo from './photo.png';
	import start from './start.png';
	import { mapStyle } from './style.ts';

	interface Props {
		points: readonly Point[];
		photos?: readonly Photo[];
		/** A place on the route to point out. */
		at?: Point;
		/** Keeps this place in the middle, for a hike that is being walked. Without it the map shows all of it. */
		center?: Point;
		/** Whether fingers can move the map. One in a page that scrolls stays still. */
		still?: boolean;
		padding?: ContentPadding;
		class?: string;
	}
	let { points, photos = [], at, center, still = false, padding, class: className }: Props = $props();

	const place = ([latitude, longitude]: Point): Coordinates => ({ latitude, longitude });
	const icon = (id: string, icon: string, coordinates: Coordinates, zIndex = 0): Marker => ({
		id,
		icon,
		coordinates,
		zIndex,
		anchor: { x: 0.5, y: 0.5 }
	});

	const route = $derived(points.map(place));
	const camera = $derived(
		center ? { coordinates: place(center), zoom: 16 } : { fit: route, fitPadding: 28 }
	);
	const markers = $derived([
		...route.slice(0, 1).map((first) => icon('start', start, first)),
		...(center ? [] : route.slice(-1).map((last) => icon('end', end, last))),
		...photos.map((one) => icon(`photo-${one.name}`, photo, one, 1)),
		...(at ? [icon('here', here, place(at), 2)] : [])
	]);
	const canMove = $derived(!still);
</script>

<MapView
	class={className}
	{mapStyle}
	cameraPosition={camera}
	{markers}
	polylines={route.length > 1
		? [
				{ id: 'edge', coordinates: route, color: '#171b19', width: 8 },
				{ id: 'route', coordinates: route, color: '#ffcb05', width: 4 }
			]
		: []}
	contentPadding={padding}
	uiSettings={{
		compassEnabled: false,
		scrollGesturesEnabled: canMove,
		zoomGesturesEnabled: canMove,
		rotationGesturesEnabled: false,
		tiltGesturesEnabled: false
	}}
/>
