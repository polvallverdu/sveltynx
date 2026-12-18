<script>
	import { requireAppKit } from './appkit-context.js';

	// NSLevelIndicator: a gauge. `variant` is `continuous`, `discrete`, `relevancy` or `rating` (stars).
	// Past `warning` it turns yellow and past `critical` red.
	let { value = 0, min = 0, max = 1, warning, critical, variant = 'continuous', label = '', class: className = '', style = '' } = $props();
	requireAppKit('LevelIndicator');
	const size = $derived(variant === 'rating' ? `width: ${Math.round(max - min) * 13}px; height: 14px` : 'align-self: stretch; height: 16px');
</script>

<native-appkit-level-indicator
	{value}
	{min}
	{max}
	{variant}
	{label}
	{...warning != null && { warning }}
	{...critical != null && { critical }}
	class={className}
	style="{size}; flex-shrink: 0; {style}"
/>
