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

	const theme = material('Checkbox');
	const roles = $derived(theme.roles);
</script>

<native-checkbox
	checked={value}
	is-disabled={!enabled}
	color-on={colors?.checkedColor ?? roles.primary}
	color-off={colors?.uncheckedColor ?? roles.onSurfaceVariant}
	mark={colors?.checkmarkColor ?? roles.onPrimary}
	scheme={theme.scheme}
	seed={theme.seed}
	class={className}
	aria-label={ariaLabel}
	onchange={(event) => {
		value = event.detail.checked;
		onCheckedChange?.(value);
	}}
></native-checkbox>
