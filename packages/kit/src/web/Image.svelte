<script>
	import '@sveltynx/kit/styles';
	import '@sveltynx/kit/keyboard';
	import '@sveltynx/kit/long-press';
	import '@sveltynx/kit/elements/image';
	import { webProps } from '@sveltynx/kit/web-props';

	let { alt, mode = 'aspectFill', blurRadius, tintColor: _, loopCount: __, ...rest } = $props();
	const tap = { role: 'button', tabindex: 0, 'data-sveltynx-tap': '' };
</script>

<x-image {mode} blur-radius={blurRadius} aria-label={alt} role={alt ? 'img' : undefined} {...webProps(rest, tap)}></x-image>
