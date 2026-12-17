<script>
	import '@sveltynx/kit/styles';
	import '@sveltynx/kit/keyboard';
	import '@sveltynx/kit/elements/image';
	import { webProps } from '@sveltynx/kit/web-props';

	let { alt, mode = 'aspectFill', ...rest } = $props();
	const tap = { role: 'button', tabindex: 0, 'data-sveltynx-tap': '' };
</script>

<x-image {mode} aria-label={alt} role={alt ? 'img' : undefined} {...webProps(rest, tap)}></x-image>
