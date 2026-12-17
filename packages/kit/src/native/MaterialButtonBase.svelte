<script>
	import { material } from './material.svelte.js';

	// `variant` is Material's: `filled`, `tonal`, `outlined` or `text`. Each button of material.js sets it.
	let {
		variant = 'filled',
		label,
		onClick,
		enabled = true,
		colors,
		borderColor,
		radius,
		'aria-label': ariaLabel,
		class: className = ''
	} = $props();

	const theme = material('Button');
	const roles = $derived(theme.roles);
	const container = $derived(
		colors?.containerColor ??
			(variant === 'filled' ? roles.primary : variant === 'tonal' ? roles.secondaryContainer : undefined)
	);
	const content = $derived(
		colors?.contentColor ??
			(variant === 'filled'
				? roles.onPrimary
				: variant === 'tonal'
					? roles.onSecondaryContainer
					: roles.primary)
	);
</script>

<native-button
	{label}
	{variant}
	{container}
	{content}
	disabled-container={colors?.disabledContainerColor}
	disabled-content={colors?.disabledContentColor}
	outline={variant === 'outlined' ? (borderColor ?? roles.outlineVariant) : undefined}
	{radius}
	scheme={theme.scheme}
	seed={theme.seed}
	is-disabled={!enabled}
	class={className}
	aria-label={ariaLabel}
	onpress={() => onClick?.()}
></native-button>
