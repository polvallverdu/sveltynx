<script>
	import { look } from './desktop.js';

	// A text field drawn in the system's look. `secure` hides what is typed.
	let {
		value = $bindable(''),
		placeholder,
		'aria-label': ariaLabel,
		secure = false,
		disabled = false,
		onChange,
		onSubmit,
		class: className = '',
		style = ''
	} = $props();
	let focused = $state(false);

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<view class="field {look()} {className}" class:focused class:off={disabled} {style}>
	<input
		class="input"
		{value}
		{placeholder}
		{disabled}
		type={secure ? 'password' : 'text'}
		aria-label={ariaLabel}
		onfocus={() => (focused = true)}
		onblur={() => (focused = false)}
		oninput={(event) => set(event.detail?.value ?? '')}
		onconfirm={() => onSubmit?.(value)}
	/>
	<view class="edge {look()}-edge" class:edge-focused={focused}></view>
</view>

<style>
	.field {
		display: flex;
		flex-direction: column;
		align-self: stretch;
		height: var(--sx-control-height);
		border-radius: var(--sx-control-radius);
		border-width: 1px;
		border-style: solid;
		border-color: var(--sx-field-border);
		background-color: var(--sx-field-fill);
		overflow: hidden;
	}
	/* AppKit draws a ring in the accent color around the field that has the keyboard. */
	.mac.focused {
		border-color: var(--sx-accent);
		box-shadow: 0 0 0 3px var(--sx-accent-ring);
		overflow: visible;
	}
	.input {
		flex: 1;
		padding: 0 8px;
		font-size: var(--sx-font-size);
		color: var(--sx-text);
	}
	/* Fluent marks the field with its bottom edge, which is the accent color with the keyboard. */
	.edge {
		height: 0;
	}
	.fluent-edge {
		height: 1px;
		background-color: var(--sx-field-edge);
	}
	.fluent-edge.edge-focused {
		height: 2px;
		background-color: var(--sx-accent);
	}
	.off {
		opacity: 0.4;
	}
</style>
