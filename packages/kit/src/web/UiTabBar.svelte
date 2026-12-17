<script>
	let { items = [], active, onSelect, class: className = '' } = $props();
</script>

<div role="tablist" class={className} style="display: flex; border-top: 1px solid rgb(118 118 128 / 0.24)">
	{#each items as item (item.href)}
		<button
			type="button"
			role="tab"
			aria-selected={active === item.href}
			style="flex: 1; height: 56px; border: 0; background: transparent; font: inherit; font-weight: 500; cursor: pointer; color: {active === item.href ? 'var(--ui-accent, #007aff)' : 'inherit'}"
			onclick={() => onSelect?.(item.href)}
		>
			{item.label}
		</button>
	{/each}
</div>
