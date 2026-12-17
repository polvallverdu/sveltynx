<script>
	import { device } from 'sveltynx/device';
	import { isGlass } from './controls.svelte.js';
	import ComposeText from './ComposeText.svelte';
	import SwiftText from './SwiftText.svelte';
	import { font, foregroundStyle, lineLimit, multilineTextAlignment } from '../swift-ui-modifiers.js';

	let { children, textStyle = {}, numberOfLines, modifiers, class: className = '', style = '' } = $props();

	const weights = {
		normal: 'regular', bold: 'bold', 100: 'ultraLight', 200: 'thin', 300: 'light', 400: 'regular',
		500: 'medium', 600: 'semibold', 700: 'bold', 800: 'heavy', 900: 'black'
	};
	const sides = { left: 'leading', center: 'center', right: 'trailing' };
	const swift = $derived([
		(textStyle.fontSize || textStyle.fontWeight) &&
			font({ size: textStyle.fontSize, weight: weights[textStyle.fontWeight] }),
		textStyle.color && foregroundStyle(textStyle.color),
		textStyle.textAlign && multilineTextAlignment(sides[textStyle.textAlign]),
		numberOfLines && lineLimit(numberOfLines),
		modifiers
	]);
	const css = $derived(
		[
			textStyle.fontSize && `font-size: ${textStyle.fontSize}px`,
			textStyle.fontWeight && `font-weight: ${textStyle.fontWeight}`,
			textStyle.lineHeight && `line-height: ${textStyle.lineHeight}px`,
			textStyle.letterSpacing && `letter-spacing: ${textStyle.letterSpacing}px`,
			textStyle.textAlign && `text-align: ${textStyle.textAlign}`,
			numberOfLines && `text-overflow: ellipsis; -webkit-line-clamp: ${numberOfLines}`
		]
			.filter(Boolean)
			.join('; ')
	);
</script>

{#if device.platform === 'ios'}
	<SwiftText modifiers={swift}>{@render children?.()}</SwiftText>
{:else if device.platform === 'android' && !isGlass()}
	<ComposeText
		color={textStyle.color}
		fontSize={textStyle.fontSize}
		fontWeight={textStyle.fontWeight}
		letterSpacing={textStyle.letterSpacing}
		lineHeight={textStyle.lineHeight}
		textAlign={textStyle.textAlign}
		maxLines={numberOfLines}
	>{@render children?.()}</ComposeText>
{:else}
	<text class={className} style="{textStyle.color ? `color: ${textStyle.color};` : ''} {css}; {style}">{@render children?.()}</text>
{/if}
