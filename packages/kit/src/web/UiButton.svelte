<script>
	let { children, label, variant = 'filled', disabled = false, onPress, class: className = '', style = '' } = $props();
	const looks = {
		filled: 'background: var(--ui-accent, #007aff); color: #ffffff; border: 0;',
		outlined: 'background: transparent; color: var(--ui-accent, #007aff); border: 1px solid currentColor;',
		text: 'background: transparent; color: var(--ui-accent, #007aff); border: 0;'
	};
</script>

<button
	type="button"
	{disabled}
	class={className}
	style="display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 44px; padding: 0 16px; border-radius: 22px; font: inherit; font-weight: 500; cursor: pointer; {looks[variant]} {disabled ? 'opacity: 0.5; cursor: default;' : ''} {style}"
	onclick={() => onPress?.()}
>
	{#if children}{@render children()}{:else}{label}{/if}
</button>
