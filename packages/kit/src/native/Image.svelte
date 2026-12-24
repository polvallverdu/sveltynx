<script>
	let { alt, mode = 'aspectFill', blurRadius, tintColor, loopCount, ...rest } = $props();
</script>

<image {mode} {alt} blur-radius={blurRadius} tint-color={tintColor} loop-count={loopCount} {...rest} />
