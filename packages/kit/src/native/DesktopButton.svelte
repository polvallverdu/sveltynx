<script>
	import { look } from './desktop.js';

	// A push button drawn in the system's look. `variant` is `filled` (the default action, in the
	// accent color), `outlined` (a plain push button) or `text` (no bezel until the pointer is on it).
	let { children, label, variant = 'outlined', disabled = false, onPress, class: className = '', style = '' } = $props();
	// On desktop the engine sends mouse events, not touches.
	let down = $state(false);
</script>

<view
	role="button"
	aria-label={label}
	aria-disabled={disabled}
	class="button {variant} {look()} {className}"
	class:off={disabled}
	class:down
	{style}
	onmousedown={() => (down = !disabled)}
	onmouseup={() => (down = false)}
	onmouseleave={() => (down = false)}
	ontap={() => !disabled && onPress?.()}
>
	{#if children}{@render children()}{:else}<text class="label label-{variant}">{label}</text>{/if}
</view>

<style>
	.button {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: center;
		align-self: flex-start;
		flex-shrink: 0;
		height: var(--sx-control-height);
		padding: 0 var(--sx-control-padding);
		border-radius: var(--sx-control-radius);
		border-width: 1px;
		border-style: solid;
		border-color: transparent;
		transition: background-color 0.1s ease-out, transform 0.45s cubic-bezier(0.3, 1.6, 0.5, 1);
	}
	/* Quick to give way under the pointer, and it springs back when let go. */
	.down {
		transform: scale(0.96);
		transition: background-color 0.1s ease-out, transform 0.1s ease-out;
	}
	.outlined {
		background-color: var(--sx-control-fill);
		border-color: var(--sx-control-border);
	}
	.outlined:hover {
		background-color: var(--sx-control-hover);
	}
	.outlined.down {
		background-color: var(--sx-control-down);
	}
	.filled {
		background-color: var(--sx-accent);
	}
	.filled:hover {
		background-color: var(--sx-accent-hover);
	}
	.filled.down {
		background-color: var(--sx-accent-down);
	}
	.text:hover {
		background-color: var(--sx-subtle-hover);
	}
	.text.down {
		background-color: var(--sx-control-down);
	}
	.off {
		opacity: 0.4;
	}
	.label {
		font-size: var(--sx-font-size);
		color: var(--sx-text);
	}
	.label-filled {
		color: var(--sx-on-accent);
	}
</style>
