<script>
	import { look, popUp } from './desktop.js';

	// A button that opens the system's menu. It chooses one of `options` ({ value, label, disabled })
	// and says which. With `pullsDown` it is a menu of actions: it keeps saying `label` and calls
	// `onSelect` with the value of the item chosen.
	let {
		children,
		options = [],
		value = $bindable(),
		label = '',
		pullsDown = false,
		disabled = false,
		onChange,
		onSelect,
		class: className = '',
		style = ''
	} = $props();
	const shown = $derived(pullsDown ? label : (options.find((option) => option.value === value)?.label ?? value ?? label));
	let open = $state(false);

	async function show(event) {
		if (disabled || open) return;
		open = true;
		try {
			const items = options.map((option) => ({
				text: String(option.label ?? option.value),
				checked: !pullsDown && option.value === value,
				disabled: option.disabled
			}));
			const index = await popUp(event, items);
			const chosen = index === null || index === undefined ? undefined : options[index];
			if (!chosen) return;
			if (pullsDown) onSelect?.(chosen.value);
			else if (chosen.value !== value) {
				value = chosen.value;
				onChange?.(chosen.value);
			}
		} finally {
			open = false;
		}
	}
</script>

{#if children}
	<view role="button" aria-label={label} aria-haspopup="menu" class="bare {className}" {style} ontap={show}>
		{@render children()}
	</view>
{:else}
	<view
		role="button"
		aria-label={label}
		aria-haspopup="menu"
		aria-disabled={disabled}
		class="button {look()} {className}"
		class:off={disabled}
		{style}
		ontap={show}
	>
		<text class="label">{shown}</text>
		{#if look() === 'mac' && !pullsDown}
			<view class="arrows">
				<view class="chevron up"></view>
				<view class="chevron down"></view>
			</view>
		{:else}
			<view class="arrows"><view class="chevron down"></view></view>
		{/if}
	</view>
{/if}

<style>
	.bare {
		display: flex;
		flex-direction: row;
		align-items: center;
		align-self: flex-start;
	}
	.button {
		display: flex;
		flex-direction: row;
		align-items: center;
		align-self: flex-start;
		flex-shrink: 0;
		gap: 8px;
		height: var(--sx-control-height);
		padding: 0 8px 0 var(--sx-control-padding);
		border-radius: var(--sx-control-radius);
		border-width: 1px;
		border-style: solid;
		border-color: var(--sx-control-border);
		background-color: var(--sx-control-fill);
	}
	.button:hover {
		background-color: var(--sx-control-hover);
	}
	.button:active {
		background-color: var(--sx-control-down);
		transform: scale(0.97);
	}
	.label {
		font-size: var(--sx-font-size);
		color: var(--sx-text);
	}
	.arrows {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		width: 12px;
	}
	/* An arrow head: two sides of a box, turned. */
	.chevron {
		width: 4px;
		height: 4px;
		border-style: solid;
		border-color: var(--sx-text-secondary);
		border-width: 0 1.5px 1.5px 0;
	}
	.up {
		transform: rotate(-135deg);
	}
	.down {
		transform: rotate(45deg);
	}
	.off {
		opacity: 0.4;
	}
</style>
