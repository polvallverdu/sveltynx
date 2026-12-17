<script>
	import { material } from './material.svelte.js';

	let {
		progress,
		color,
		trackColor,
		size = 40,
		'aria-label': ariaLabel = 'Loading',
		class: className = ''
	} = $props();

	const theme = material('CircularProgressIndicator');
	const roles = $derived(theme.roles);
	const percent = $derived(progress === undefined ? undefined : Math.round(Math.min(1, Math.max(0, progress)) * 100));
</script>

<native-spinner
	value={progress ?? -1}
	{size}
	indicator={color ?? roles.primary}
	track={trackColor}
	scheme={theme.scheme}
	seed={theme.seed}
	class={className}
	style="width: {size}px; height: {size}px"
	role="progressbar"
	aria-label={ariaLabel}
	aria-valuetext={percent === undefined ? undefined : `${percent}%`}
></native-spinner>
