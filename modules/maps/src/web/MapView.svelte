<script>
	import { onMount } from 'svelte';
	import { theme } from 'sveltynx/device';
	import { fitted, isDarkScheme } from '../shared.js';
	import { webConfig } from './engine.js';

	const props = $props();

	let container = $state.raw();
	let map = $state.raw();
	let failure = $state('');
	let width = $state(0);
	let height = $state(0);
	const fit = (camera) => fitted(camera, { width, height }, props.contentPadding);
	const dark = $derived(isDarkScheme(props.colorScheme, theme.current === 'dark'));

	onMount(() => {
		let isGone = false;
		let made;
		const first = { ...props, cameraPosition: fit(props.cameraPosition) };
		const config = webConfig();
		const making =
			config.provider === 'google'
				? import('./google.js').then(({ createGoogle }) =>
						createGoogle(container, config.googleMapsApiKey, first, dark, () => props)
					)
				: import('./maplibre.js').then(({ createMapLibre }) =>
						createMapLibre(container, first, dark, () => props)
					);
		making.then(
			(created) => {
				made = created;
				if (isGone) created.destroy();
				else map = created;
			},
			(error) => {
				failure = error instanceof Error ? error.message : String(error);
				console.error(error);
			}
		);
		return () => {
			isGone = true;
			made?.destroy();
		};
	});

	// Reading every prop here makes a change to any of them update the map.
	$effect(() => {
		const all = { ...props, cameraPosition: fit(props.cameraPosition) };
		map?.update(all, dark);
	});

	const ready = () => {
		if (!map) throw new Error('The map has not loaded yet');
		return map;
	};
	export const setCameraPosition = async (config = {}) => ready().setCamera(fit(config) ?? {});
	export const selectMarker = async (id, options = {}) => ready().selectMarker(id, options);
	export const selectAnnotation = selectMarker;
</script>

<div
	bind:this={container}
	bind:clientWidth={width}
	bind:clientHeight={height}
	class={props.class ?? ''}
	style={props.style ?? ''}
	class:sveltynx-map={true}
>
	{#if failure}<p class="sveltynx-map-failure">{failure}</p>{/if}
</div>

<style>
	/* No weight, so that the page's own classes win. */
	:where(.sveltynx-map) {
		position: relative;
		overflow: hidden;
	}
	.sveltynx-map-failure {
		padding: 1rem;
		font: 14px sans-serif;
	}
</style>
