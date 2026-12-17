<script>
	let { value = $bindable(0), onValueChange, min = 0, max = 1, step, disabled = false, class: className = '' } = $props();
</script>

<input
	type="range"
	{min}
	{max}
	step={step ?? 'any'}
	{value}
	{disabled}
	class={className}
	style="width: 100%; min-height: 44px; accent-color: var(--ui-accent, #007aff)"
	oninput={(event) => {
		value = Number(event.currentTarget.value);
		onValueChange?.(value);
	}}
/>
