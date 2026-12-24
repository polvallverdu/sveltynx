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
	role="switch"
	aria-checked={checked}
	aria-label={label}
	{disabled}
	class="sveltynx-switch {disabled ? 'sveltynx-off' : ''} {className}"
	ontap={toggle}
>
	{#if label}<text class="sveltynx-label">{label}</text>{/if}
	<view class="sveltynx-switch-track {checked ? 'sveltynx-switch-track-on' : ''}">
		<view class="sveltynx-switch-thumb {checked ? 'sveltynx-switch-thumb-on' : ''}"></view>
	</view>
	{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
</button>
