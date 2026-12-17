<script>
	import { material } from './material.svelte.js';

	let {
		value = $bindable(false),
		onCheckedChange,
		enabled = true,
		colors,
		'aria-label': ariaLabel,
		class: className = ''
	} = $props();

	const theme = material('Switch');
	const roles = $derived(theme.roles);
</script>

<native-switch
	checked={value}
	is-disabled={!enabled}
	thumb-on={colors?.checkedThumbColor ?? roles.onPrimary}
	track-on={colors?.checkedTrackColor ?? roles.primary}
	thumb-off={colors?.uncheckedThumbColor ?? roles.outline}
	track-off={colors?.uncheckedTrackColor ?? roles.surfaceContainerHighest}
	outline={colors?.uncheckedBorderColor ?? roles.outline}
	scheme={theme.scheme}
	seed={theme.seed}
	class={className}
	aria-label={ariaLabel}
	onchange={(event) => {
		value = event.detail.checked;
		onCheckedChange?.(value);
	}}
></native-switch>
