<script>
	import { material } from './material.svelte.js';

	let { progress, color, trackColor, 'aria-label': ariaLabel = 'Progress', class: className = '' } = $props();

	const theme = material('LinearProgressIndicator');
	const roles = $derived(theme.roles);
	const percent = $derived(progress === undefined ? undefined : Math.round(Math.min(1, Math.max(0, progress)) * 100));
</script>

<native-progress
	value={progress ?? -1}
	indicator={color ?? roles.primary}
	track={trackColor ?? roles.secondaryContainer}
	scheme={theme.scheme}
	seed={theme.seed}
	class={className}
	style="width: 100%"
	role="progressbar"
	aria-label={ariaLabel}
	aria-valuetext={percent === undefined ? undefined : `${percent}%`}
></native-progress>
