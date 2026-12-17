<script>
	import Icon from './Icon.svelte';
	import { material, provideContent, useMaterialColors } from './material.svelte.js';

	// `variant` is Material's: `filled`, `tonal`, `outlined` or `text`. Each button of material.js sets it.
	let {
		variant = 'filled',
		children,
		label,
		leadingIcon,
		trailingIcon,
		height = 40,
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

	// Material's padding: 24 at the ends of a filled or outlined button, 12 for a text button, and 16 (12
	// for a text button) on the side of an icon.
	const wide = $derived(filled || variant === 'outlined');
	const near = $derived(wide ? 16 : 12);
	const far = $derived(wide ? 24 : leadingIcon || trailingIcon ? 16 : 12);
	// As Compose's `minimumInteractiveComponentSize`: a finger can hit it 48 pixels high, while Material
	// draws it `height` high in the middle.
	const area = $derived(Math.max(48, height));
</script>

<native-button
	{variant}
	{container}
	content={ink}
	disabled-container={colors?.disabledContainerColor}
	outline={variant === 'outlined' ? (borderColor ?? roles.current.outlineVariant) : undefined}
	{radius}
	visual-height={height}
	scheme={theme.scheme}
	seed={theme.seed}
	is-disabled={!enabled}
	aria-label={ariaLabel}
	aria-disabled={!enabled}
	class={className}
	style="display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 8px; height: {area}px; padding: 0 {trailingIcon
		? near
		: far}px 0 {leadingIcon ? near : far}px; {style}"
	ontap={() => enabled && onClick?.()}
>
	{#if leadingIcon}<Icon path={leadingIcon} size={18} style="color: {shown}" />{/if}
	{#if children}
		{@render children()}
	{:else if label !== undefined}
		<text style="color: {shown}; font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: 0.1px"
			>{label}</text
		>
	{/if}
	{#if trailingIcon}<Icon path={trailingIcon} size={18} style="color: {shown}" />{/if}
</native-button>
