<script>
	import { DropdownMenu } from 'bits-ui';

	/** `choose` gets the index, or null. `icon` draws a path. */
	let { anchor, items, choose } = $props();

	let chosen = null;
</script>

{#snippet icon(lines)}
	<svg viewBox="0 0 24 24" aria-hidden="true">
		{#each [lines].flat() as d (d)}<path {d} />{/each}
	</svg>
{/snippet}

{#snippet content(item)}
	{#if item.icon}{@render icon(item.icon)}{/if}
	<span>{item.text}</span>
	{#if item.checked}{@render icon('M20 6 9 17l-5-5')}{/if}
{/snippet}

<DropdownMenu.Root open onOpenChangeComplete={(open) => open || choose(chosen)}>
	<!-- Over a <dialog> there is only what is in it. -->
	<DropdownMenu.Portal to={anchor.closest('dialog') ?? document.body}>
		<DropdownMenu.Content
			class="sveltynx-menu"
			customAnchor={anchor}
			align="start"
			sideOffset={4}
			collisionPadding={8}
			loop
			aria-label={anchor.getAttribute('aria-label') ?? anchor.textContent.trim()}
			onCloseAutoFocus={(event) => {
				event.preventDefault();
				anchor.focus?.();
			}}
		>
			{#each items as item, index (index)}
				{@const props = {
					class: 'sveltynx-menu-item',
					'data-style': item.style,
					disabled: item.disabled,
					textValue: item.text,
					onSelect: () => (chosen = index)
				}}
				{#if item.checked === undefined}
					<DropdownMenu.Item {...props}>{@render content(item)}</DropdownMenu.Item>
				{:else}
					<DropdownMenu.CheckboxItem {...props} checked={item.checked}>
						{@render content(item)}
					</DropdownMenu.CheckboxItem>
				{/if}
			{/each}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>

<style>
	:global(.sveltynx-menu) {
		box-sizing: border-box;
		z-index: 100;
		min-width: 160px;
		max-width: calc(100vw - 16px);
		max-height: var(--bits-dropdown-menu-content-available-height);
		padding: 8px;
		overflow: auto;
		border: 1px solid var(--border, transparent);
		border-radius: 12px;
		background: var(--card, Canvas);
		color: var(--foreground, CanvasText);
		font: 16px/1.4 system-ui, sans-serif;
		box-shadow: 0 8px 32px rgba(0, 0, 0, 0.25);
	}
	:global(.sveltynx-menu:focus) {
		outline: none;
	}
	:global(.sveltynx-menu-item) {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		padding: 0 12px;
		border-radius: 8px;
		outline: none;
		cursor: pointer;
		user-select: none;
	}
	:global(.sveltynx-menu-item[data-highlighted]) {
		background: var(--secondary, rgba(128, 128, 128, 0.2));
	}
	:global(.sveltynx-menu-item[data-style='destructive']) {
		color: var(--destructive, #dc2626);
	}
	:global(.sveltynx-menu-item[data-disabled]) {
		opacity: 0.4;
		cursor: default;
	}
	span {
		flex: 1;
	}
	svg {
		flex-shrink: 0;
		width: 20px;
		height: 20px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
