<script>
	import { frameOf, look } from './desktop.js';

	// A slider drawn in the system's look. With `step`, it stops only at those values.
	let { value = $bindable(0), min = 0, max = 1, step = 0, disabled = false, onChange, class: className = '', style = '' } = $props();

	// The thumb is a drop on macOS, wider than it is tall, and a circle elsewhere.
	const thumb = { mac: 26, fluent: 20 }[look()];
	const part = $derived(max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0);
	let width = $state(0);
	// Where the slider starts across the page while the user drags its thumb.
	let left = $state();

	/** Puts the thumb's middle `x` points from the slider's start. */
	function moveTo(x) {
		if (width <= thumb) return;
		const across = Math.min(1, Math.max(0, (x - thumb / 2) / (width - thumb)));
		let next = min + across * (max - min);
		if (step > 0) next = Math.min(max, min + Math.round((next - min) / step) * step);
		if (next === value) return;
		value = next;
		onChange?.(next);
	}

	// A mouse event says where the pointer is across the page, so the slider asks where it is itself.
	async function press(event) {
		if (disabled) return;
		const at = event.clientX;
		const frame = await frameOf(event);
		if (!frame) return;
		width = frame.width;
		left = frame.left;
		moveTo(at - left);
	}
</script>

<view
	role="slider"
	aria-valuemin={min}
	aria-valuemax={max}
	aria-valuenow={value}
	aria-disabled={disabled}
	class="slider {className}"
	class:off={disabled}
	{style}
	onlayoutchange={(event) => (width = event.detail?.width ?? width)}
	onmousedown={press}
>
	<view class="track {look()}-track"><view class="filled" style="width: {part * 100}%"></view></view>
	<view class="thumb {look()}-thumb" class:held={left !== undefined} style="transform: translateX({part * Math.max(0, width - thumb)}px)">
		{#if look() === 'fluent'}<view class="dot"></view>{/if}
	</view>
	{#if left !== undefined}
		<!-- Over the whole page while the button is down, so the drag goes on outside the slider. -->
		<view
			class="drag"
			onmousemove={(event) => moveTo(event.clientX - left)}
			onmouseup={() => (left = undefined)}
			onmouseleave={() => (left = undefined)}
		></view>
	{/if}
</view>

<style>
	.slider {
		display: flex;
		flex-direction: row;
		align-items: center;
		align-self: stretch;
		height: var(--sx-control-height);
		min-width: 60px;
	}
	.track {
		flex: 1;
		height: 4px;
		border-radius: 3px;
		background-color: var(--sx-track);
		overflow: hidden;
	}
	.mac-track {
		height: 6px;
	}
	.filled {
		height: 6px;
		background-color: var(--sx-accent);
	}
	.thumb {
		position: absolute;
		left: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 20px;
		border-radius: 10px;
	}
	.mac-thumb {
		width: 26px;
		height: 18px;
		border-radius: 9px;
		border-width: 1px;
		border-style: solid;
		border-color: transparent;
		background-color: #ffffff;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
		transition: height 0.3s cubic-bezier(0.3, 1.6, 0.5, 1), background-color 0.2s ease-out;
	}
	/* Glass while the user drags it: taller, see-through, with a bright edge. */
	.mac-thumb.held {
		height: 24px;
		border-radius: 12px;
		background-color: rgba(255, 255, 255, 0.35);
		border-color: rgba(255, 255, 255, 0.75);
		box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
	}
	.fluent-thumb {
		background-color: var(--sx-field-fill);
		border-width: 1px;
		border-style: solid;
		border-color: var(--sx-control-border);
	}
	.dot {
		width: 12px;
		height: 12px;
		border-radius: 6px;
		background-color: var(--sx-accent);
	}
	.drag {
		position: fixed;
		left: 0;
		top: 0;
		right: 0;
		bottom: 0;
	}
	.off {
		opacity: 0.4;
	}
</style>
