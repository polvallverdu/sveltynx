<script>
	let { children, items = [], label, class: className = '' } = $props();
	let open = $state(false);
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && (open = false)} />

<span class={className} style="position: relative; display: inline-flex">
	<button
		type="button"
		aria-haspopup="menu"
		aria-expanded={open}
		style="min-height: 44px; padding: 0 12px; border: 0; background: transparent; font: inherit; cursor: pointer; color: var(--ui-accent, #007aff)"
		onclick={() => (open = !open)}
	>
		{#if children}{@render children()}{:else}{label}{/if}
	</button>
	{#if open}
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div style="position: fixed; inset: 0; z-index: 99" onclick={() => (open = false)}></div>
		<div
			role="menu"
			style="position: absolute; top: 100%; right: 0; z-index: 100; min-width: 200px; padding: 6px; border-radius: 14px; background: var(--ui-surface, #ffffff); color: #000000; box-shadow: 0 8px 32px rgb(0 0 0 / 0.2)"
		>
			{#each items as item (item.label)}
				<button
					type="button"
					role="menuitem"
					disabled={item.disabled}
					style="display: block; width: 100%; min-height: 40px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; font: inherit; text-align: left; cursor: pointer; color: {item.destructive ? '#ff3b30' : 'inherit'}"
					onclick={() => {
						open = false;
						item.onPress?.();
					}}
				>
					{item.label}
				</button>
			{/each}
		</div>
	{/if}
</span>
