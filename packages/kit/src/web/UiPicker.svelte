<script>
	let { options = [], value = $bindable(), onValueChange, label, variant = 'segmented', disabled = false, class: className = '' } = $props();

	function set(next) {
		value = next;
		onValueChange?.(next);
	}
</script>

{#if variant === 'menu'}
	<select
		aria-label={label}
		{disabled}
		class={className}
		style="min-height: 44px; font: inherit"
		onchange={(event) => set(event.currentTarget.value)}
	>
		{#each options as option (option.value)}
			<option value={option.value} selected={option.value === value}>{option.label ?? option.value}</option>
		{/each}
	</select>
{:else}
	<div
		role="radiogroup"
		aria-label={label}
		class={className}
		style="display: flex; padding: 2px; border-radius: 10px; background: rgb(118 118 128 / 0.16)"
	>
		{#each options as option (option.value)}
			<button
				type="button"
				role="radio"
				aria-checked={option.value === value}
				{disabled}
				style="flex: 1; min-height: 36px; border: 0; border-radius: 8px; font: inherit; cursor: pointer; color: inherit; background: {option.value === value ? 'var(--ui-surface, #ffffff)' : 'transparent'}; {option.value === value ? 'box-shadow: 0 1px 3px rgb(0 0 0 / 0.2); color: #000000;' : ''}"
				onclick={() => set(option.value)}
			>
				{option.label ?? option.value}
			</button>
		{/each}
	</div>
{/if}
