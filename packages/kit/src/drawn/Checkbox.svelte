<script>
	import '#platform/controls.css';

	let { checked = $bindable(false), label, name, disabled = false, onchange, class: className = '' } = $props();

	function toggle() {
		if (disabled) return;
		checked = !checked;
		onchange?.(checked);
	}
</script>

<button
	type="button"
	role="checkbox"
	aria-checked={checked}
	aria-label={label}
	{disabled}
	class="sveltynx-checkbox {disabled ? 'sveltynx-off' : ''} {className}"
	ontap={toggle}
>
	<view class="sveltynx-checkbox-box {checked ? 'sveltynx-checkbox-on' : ''}">
		{#if checked}<view class="sveltynx-checkbox-mark"></view>{/if}
	</view>
	{#if label}<text class="sveltynx-label">{label}</text>{/if}
	{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
</button>
