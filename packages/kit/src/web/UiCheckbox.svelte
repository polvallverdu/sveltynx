<script>
	let { value = $bindable(false), onValueChange, label, disabled = false, class: className = '' } = $props();
</script>

<label class={className} style="display: flex; align-items: center; gap: 12px; min-height: 44px">
	
	<input
		type="checkbox"
		
		checked={value}
		{disabled}
		style="width: 20px; height: 20px; accent-color: var(--ui-accent, #007aff)"
		onchange={(event) => {
			value = event.currentTarget.checked;
			onValueChange?.(value);
		}}
	/>
	{#if label}<span>{label}</span>{/if}
</label>
