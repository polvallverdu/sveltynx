<!-- A button that opens the phone's own menu next to it. -->
<script lang="ts">
	import { dismiss, type MenuItem, showMenu } from '@sveltynx/dialogs';
	import { type ComponentProps, onDestroy } from 'svelte';
	import { Button } from '@sveltynx/kit/components';

	interface Item extends MenuItem {
		onselect?: () => void;
	}
	/** The rest goes to the `Button`. */
	interface Props extends Omit<ComponentProps<typeof Button>, 'ontap' | 'href' | 'type'> {
		items: readonly Item[];
		/** Any item. An item can also have its own. */
		onselect?: (index: number) => void;
	}

	let { items, onselect, children, icon, variant = 'outline', ...rest }: Props = $props();

	let isOpen = false;

	async function open(event: Event) {
		isOpen = true;
		const index = await showMenu(event, items);
		isOpen = false;
		if (index === null) return;
		items[index]?.onselect?.();
		onselect?.(index);
	}
	// The menu is not part of the page, so it would stay when the page goes away.
	onDestroy(() => {
		if (isOpen) dismiss();
	});
</script>

<Button {variant} {children} {icon} {...rest} ontap={open} />
