<script>
	let { children, label, isExpanded = $bindable(false), onIsExpandedChange, class: className = '' } = $props();
</script>

<details
	class={className}
	open={isExpanded}
	ontoggle={(event) => {
		if (event.currentTarget.open === isExpanded) return;
		isExpanded = event.currentTarget.open;
		onIsExpandedChange?.(isExpanded);
	}}
>
	<summary style="min-height: 44px; display: flex; align-items: center; cursor: pointer">{label}</summary>
	{@render children?.()}
</details>
