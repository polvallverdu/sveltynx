<script>
	import { look } from './desktop.js';

	// A switch drawn in the system's look. On macOS its thumb is a drop: it grows and turns to glass
	// under the pointer, and springs to the other side.
	let { value = $bindable(false), label, disabled = false, onChange, class: className = '', style = '' } = $props();

	// How far the thumb goes: the track without the thumb and the space around it.
	const travel = { mac: 16, fluent: 20 }[look()];
	// On desktop the engine sends mouse events, not touches.
	let down = $state(false);
	// A held thumb is wider, so it starts earlier on the far side to stay in the track.
	const at = $derived(value ? travel - (down && look() === 'mac' ? 4 : 0) : 0);

	function toggle() {
		if (disabled) return;
		value = !value;
		onChange?.(value);
	}
</script>

<view
	role="switch"
	aria-checked={value}
	aria-label={label}
	aria-disabled={disabled}
	class="track {look()} {className}"
	class:on={value}
	class:off={disabled}
	{style}
	onmousedown={() => (down = !disabled)}
	onmouseup={() => (down = false)}
	onmouseleave={() => (down = false)}
	ontap={toggle}
>
	<view class="thumb {look()}-thumb" class:thumb-on={value} class:held={down} style="transform: translateX({at}px)"></view>
</view>

<style>
	.track {
		display: flex;
		flex-direction: row;
		align-items: center;
		flex-shrink: 0;
		border-width: 1px;
		border-style: solid;
		border-color: var(--sx-switch-border);
		background-color: var(--sx-switch-off);
		transition: background-color 0.25s ease-out;
	}
	.mac {
		width: 54px;
		height: 24px;
		border-radius: 12px;
		padding: 0 1px;
	}
	.fluent {
		width: 40px;
		height: 20px;
		border-radius: 10px;
		padding: 0 3px;
	}
	.on {
		background-color: var(--sx-accent);
		border-color: var(--sx-accent);
	}
	.on:hover {
		background-color: var(--sx-accent-hover);
	}
	.mac-thumb {
		width: 34px;
		height: 20px;
		border-radius: 10px;
		border-width: 1px;
		border-style: solid;
		border-color: transparent;
		background-color: #ffffff;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
		transition: transform 0.45s cubic-bezier(0.3, 1.6, 0.5, 1), width 0.2s cubic-bezier(0.2, 0.8, 0.2, 1),
			background-color 0.2s ease-out;
	}
	/* Glass under the pointer: wider, see-through, with a bright edge. */
	.mac-thumb.held {
		width: 38px;
		background-color: rgba(255, 255, 255, 0.35);
		border-color: rgba(255, 255, 255, 0.75);
		box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
	}
	.fluent-thumb {
		width: 12px;
		height: 12px;
		border-radius: 6px;
		background-color: var(--sx-thumb-off);
		transition: transform 0.15s ease-out, width 0.1s ease-out;
	}
	.fluent-thumb.held {
		width: 16px;
	}
	.fluent-thumb.thumb-on {
		background-color: var(--sx-on-accent);
	}
	.off {
		opacity: 0.4;
	}
</style>
