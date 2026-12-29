<script>
	import '@sveltynx/kit/styles';
	import '@sveltynx/kit/keyboard';
	import '@sveltynx/kit/long-press';
	import '@sveltynx/kit/elements/text';
	import { webProps } from '@sveltynx/kit/web-props';

	let { children, maxLines, selectable, ...rest } = $props();
	const tap = { role: 'button', tabindex: 0, 'data-sveltynx-tap': '' };
</script>

<x-text text-maxline={maxLines} text-selection={selectable} {...webProps(rest, tap)}>{@render children?.()}</x-text>
