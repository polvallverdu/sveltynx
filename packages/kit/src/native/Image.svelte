<script>
	let { alt, mode = 'aspectFill', ...rest } = $props();
</script>

<image {mode} aria-label={alt} role={alt ? 'img' : undefined} {...rest} />
