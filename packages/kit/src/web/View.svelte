<script>
	import '@sveltynx/kit/styles';
	import '@sveltynx/kit/keyboard';
	import '@sveltynx/kit/long-press';
	import '@sveltynx/kit/elements/view';
	import { webProps } from '@sveltynx/kit/web-props';

	let { children, ...rest } = $props();
	// What a view that can be tapped needs for a keyboard.
	const tap = { role: 'button', tabindex: 0, 'data-sveltynx-tap': '' };
</script>

<x-view {...webProps(rest, tap)}>{@render children?.()}</x-view>
