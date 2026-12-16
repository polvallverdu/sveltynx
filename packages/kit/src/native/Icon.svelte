<script>
	let { path, size = 24, class: className = '', style = '' } = $props();

	// A path that starts with `m` starts from the corner, not from where the one before it ended.
	const lines = $derived([path].flat().map((line) => `M0 0${line}`).join(''));
</script>

<native-icon
	path={lines}
	class={className}
	style="width: {size}px; height: {size}px; {style}"
/>
