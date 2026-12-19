<script>
	import { look } from './desktop.js';

	// One of a few `options` ({ value, label }), all in view: AppKit's segmented control. What marks
	// the chosen one slides to it.
	let { options = [], value = $bindable(), label, disabled = false, onChange, class: className = '', style = '' } = $props();

	// Where each segment is in the control, from its own layout.
	let places = $state({});
	const chosen = $derived(places[options.findIndex((option) => option.value === value)]);

	function choose(next) {
		if (disabled || next === value) return;
		value = next;
		onChange?.(next);
	}
</script>

<view role="radiogroup" aria-label={label} class="group {look()} {className}" class:off={disabled} {style}>
	{#if chosen}
		<view class="pill {look()}-pill" style="width: {chosen.width}px; transform: translateX({chosen.left}px)"></view>
	{/if}
	{#each options as option, index (option.value)}
		<view
			role="radio"
			aria-checked={option.value === value}
			class="segment"
			onlayoutchange={(event) => (places[index] = { left: event.detail.left, width: event.detail.width })}
			ontap={() => choose(option.value)}
		>
			<text class="label">{option.label ?? option.value}</text>
		</view>
	{/each}
</view>

<style>
	.group {
		display: flex;
		flex-direction: row;
		align-items: stretch;
		align-self: flex-start;
		flex-shrink: 0;
		height: var(--sx-control-height);
		border-radius: var(--sx-control-radius);
		background-color: var(--sx-control-fill);
		border-width: 1px;
		border-style: solid;
		border-color: var(--sx-control-border);
	}
	.segment {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 12px;
		border-radius: var(--sx-control-radius);
	}
	.segment:hover {
		background-color: var(--sx-subtle-hover);
	}
	.pill {
		position: absolute;
		left: 0;
		top: 2px;
		bottom: 2px;
		border-radius: 5px;
		background-color: var(--sx-selected);
	}
	.mac-pill {
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
		transition: transform 0.45s cubic-bezier(0.25, 1.25, 0.45, 1), width 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.fluent-pill {
		border-bottom-width: 2px;
		border-bottom-style: solid;
		border-bottom-color: var(--sx-accent);
		transition: transform 0.15s ease-out, width 0.15s ease-out;
	}
	.label {
		font-size: var(--sx-font-size);
		color: var(--sx-text);
	}
	.off {
		opacity: 0.4;
	}
</style>
