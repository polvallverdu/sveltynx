<script>
	import { theme } from 'sveltynx/device';
	import { elementId, nativeModule } from 'sveltynx/module';
	import { clicked, isDarkScheme, listenedEvents, nativeProps, styleFor } from '../shared.js';

	const props = $props();

	const values = $derived(nativeProps(props));
	const dark = $derived(isDarkScheme(props.colorScheme, theme.current === 'dark'));
	const mapStyle = $derived(styleFor(props.mapStyle, dark));
	const listens = $derived(listenedEvents(props));

	let element = $state.raw();
	const maps = nativeModule('Maps');
	const run = (method, ...args) => {
		if (!element) return Promise.reject(new Error('The map is not on the page yet'));
		return maps.callAsync(method, elementId(element), ...args);
	};
	export const setCameraPosition = (config = {}) => run('setCameraPosition', config);
	export const selectMarker = (id, options = {}) => run('selectMarker', id ?? null, options);
	export const selectAnnotation = selectMarker;
</script>

<native-map
	bind:this={element}
	class={props.class ?? ''}
	style={props.style ?? ''}
	markers={values.markers}
	polylines={values.polylines}
	polygons={values.polygons}
	circles={values.circles}
	ui={values.ui}
	properties={values.properties}
	padding={values.padding}
	camera={values.camera}
	user-location={values.userLocation}
	map-id={values.mapId}
	map-style={mapStyle}
	{dark}
	{listens}
	onmaploaded={() => props.onmaploaded?.()}
	onmapclick={(event) => props.onmapclick?.(event.detail)}
	onmaplongclick={(event) => props.onmaplongclick?.(event.detail)}
	onpoiclick={(event) => props.onpoiclick?.(event.detail)}
	oncameramove={(event) => props.oncameramove?.(event.detail)}
	onitemclick={(event) => clicked(props, event.detail)}
/>
