<script>
	let { children, matchContents = false, class: className = '', style = '' } = $props();
	const hug = $derived(matchContents === true || matchContents?.horizontal ? 'align-self: flex-start;' : '');
</script>

<div class={className} style="display: flex; flex-direction: column; {hug} {style}">{@render children?.()}</div>
