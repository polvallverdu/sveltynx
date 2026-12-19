<script>
	import { look } from './desktop.js';

	// A checkbox drawn in the system's look, with its words after it.
	let { value = $bindable(false), label, disabled = false, onChange, class: className = '', style = '' } = $props();

	function toggle() {
		if (disabled) return;
		value = !value;
		onChange?.(value);
	}
</script>

<view
	role="checkbox"
	aria-checked={value}
	aria-label={label}
	aria-disabled={disabled}
	class="row {className}"
	class:off={disabled}
	{style}
	ontap={toggle}
>
	<view class="box {look()}" class:on={value}>
		{#if value}<view class="mark {look()}-mark"></view>{/if}
	</view>
	{#if label}<text class="label">{label}</text>{/if}
</view>

<style>
	.row {
		display: flex;
		flex-direction: row;
		align-items: center;
		align-self: flex-start;
		gap: 8px;
		min-height: var(--sx-control-height);
	}
	.box {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		border-width: 1px;
		border-style: solid;
		border-color: var(--sx-box-border);
		background-color: var(--sx-box-fill);
		transition: background-color 0.15s ease-out;
	}
	.mac {
		width: 16px;
		height: 16px;
		border-radius: 5px;
	}
	.fluent {
		width: 20px;
		height: 20px;
		border-radius: 4px;
	}
	.on {
		border-color: var(--sx-accent);
		background-color: var(--sx-accent);
	}
	/* A check mark: two sides of a box, turned. */
	.mark {
		border-style: solid;
		border-color: var(--sx-on-accent);
		border-width: 0 2px 2px 0;
		transform: translateY(-1px) rotate(45deg);
	}
	.mac-mark {
		width: 4px;
		height: 9px;
	}
	.fluent-mark {
		width: 5px;
		height: 10px;
	}
	.label {
		font-size: var(--sx-font-size);
		color: var(--sx-text);
	}
	.off {
		opacity: 0.4;
	}
</style>
