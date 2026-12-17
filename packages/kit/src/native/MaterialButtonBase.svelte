<script>
	import { material, provideContent, useMaterialColors } from './material.svelte.js';

	// `variant` is Material's: `filled`, `tonal`, `outlined` or `text`. Each button of material.js sets it.
	let {
		variant = 'filled',
		children,
		label,
		onClick,
		enabled = true,
		colors,
		borderColor,
		radius,
		'aria-label': ariaLabel,
		class: className = '',
		style = ''
	} = $props();

	const theme = material('Button');
	const roles = useMaterialColors();
	const filled = $derived(variant === 'filled' || variant === 'tonal');
	const container = $derived(
		colors?.containerColor ??
			(variant === 'filled'
				? roles.current.primary
				: variant === 'tonal'
					? roles.current.secondaryContainer
					: undefined)
	);
	const ink = $derived(
		colors?.contentColor ??
			(variant === 'filled'
				? roles.current.onPrimary
				: variant === 'tonal'
					? roles.current.onSecondaryContainer
					: roles.current.primary)
	);
	// Material's disabled text: what is on the page, at 38%.
	const onSurface = $derived(roles.current.onSurface);
	const shown = $derived(
		enabled
			? ink
			: (colors?.disabledContentColor ??
					(/^#[0-9a-f]{6}/i.test(onSurface) ? `${onSurface.slice(0, 7)}61` : onSurface))
	);
	provideContent(() => shown);
</script>

<native-button
	{variant}
	{container}
	content={ink}
	disabled-container={colors?.disabledContainerColor}
	outline={variant === 'outlined' ? (borderColor ?? roles.current.outlineVariant) : undefined}
	{radius}
	scheme={theme.scheme}
	seed={theme.seed}
	is-disabled={!enabled}
	aria-label={ariaLabel}
	aria-disabled={!enabled}
	class={className}
	style="display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 8px; height: 40px; padding: 0 {filled ||
	variant === 'outlined'
		? 24
		: 12}px; {style}"
	ontap={() => enabled && onClick?.()}
>
	{#if children}
		{@render children()}
	{:else if label !== undefined}
		<text style="color: {shown}; font-size: 14px; font-weight: 500; letter-spacing: 0.1px">{label}</text>
	{/if}
</native-button>
