<script>
	let { class: className = '', style = '', children } = $props();
</script>

<!-- A browser has no panels in space, also in WebXR: it stays on the page. -->
<div class={className} {style}>
	{@render children?.()}
</div>
