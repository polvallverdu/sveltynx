<script>
	import { content } from './material.svelte.js';

	// As Jetpack Compose's `Text`: inside a button it takes the button's color and Material's label type.
	let { children, color, class: className = '', style = '' } = $props();

	const inside = content();
	const shown = $derived(color ?? inside?.());
</script>

<text
	class={className}
	style="{shown ? `color: ${shown};` : ''} {inside ? 'font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: 0.1px;' : ''} {style}"
	>{@render children?.()}</text
>
