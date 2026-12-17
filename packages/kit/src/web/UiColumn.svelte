<script>
	let { children, alignment = 'start', spacing, class: className = '', style = '' } = $props();
	const flex = { start: 'flex-start', center: 'center', end: 'flex-end' };
</script>

<div
	class={className}
	data-ui-axis="column"
	style="display: flex; flex-direction: column; align-items: {flex[alignment]}; gap: {spacing ?? 8}px; {style}"
>
	{@render children?.()}
</div>
