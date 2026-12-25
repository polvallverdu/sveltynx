<!-- bits-ui has what a menu needs: a click outside, escape, arrows, first letters, and the focus. -->
<script>
	import './controls.css';
	import { DropdownMenu } from 'bits-ui';
	import Icon from './Icon.svelte';

	let { label, items, anchor, onclose } = $props();

	let chosen;
	/** After it is gone, so that what is chosen can open something or take the focus. */
	function closed(open) {
		if (open) return;
		onclose();
		chosen?.onPress?.();
	}
</script>

<DropdownMenu.Root open onOpenChangeComplete={closed}>
	<DropdownMenu.Portal to={anchor.closest('dialog') ?? document.body}>
		<DropdownMenu.Content
			class="sveltynx-popover"
			customAnchor={anchor}
			align="end"
			sideOffset={4}
			collisionPadding={8}
			loop
			aria-label={label}
			onCloseAutoFocus={(event) => {
				event.preventDefault();
				anchor.focus();
			}}
		>
			{#each items as item (item.label)}
				<DropdownMenu.Item
					class="sveltynx-option {item.destructive ? 'sveltynx-option-danger' : ''}"
					disabled={item.disabled}
					textValue={item.label}
					onSelect={() => (chosen = item)}
				>
					{#if item.icon}<Icon path={item.icon} size={20} />{/if}
					<span class="sveltynx-option-text">{item.label}</span>
				</DropdownMenu.Item>
			{/each}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
