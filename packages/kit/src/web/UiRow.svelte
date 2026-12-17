<script>
	let { children, alignment = 'start', spacing, class: className = '', style = '' } = $props();
	const flex = { start: 'flex-start', center: 'center', end: 'flex-end' };
</script>

<div
	class={className}
	data-ui-axis="row"
	style="display: flex; flex-direction: row; align-items: {flex[alignment]}; gap: {spacing ?? 8}px; {style}"
>
	{@render children?.()}
</div>
