<script>
	import Node from './ComposeNode.svelte';

	// `items` are the buttons on the right: { label, icon, name, onClick, menu, disabled }. A `menu` is
	// a list of the same, which the button opens.
	let { modifiers, items = [], leadingItems = [], onBack, ...props } = $props();

	// The phone answers with an id, as it cannot keep a function.
	const named = $derived.by(() => {
		const found = new Map();
		const name = (list, prefix) =>
			list.map(({ onClick, menu, ...rest }, index) => {
				const id = `${prefix}${index}`;
				if (onClick) found.set(id, onClick);
				return { ...rest, id, ...(menu && { menu: name(menu, `${id}.`) }) };
			});
		return { items: name(items, 'i'), leadingItems: name(leadingItems, 'l'), found };
	});
</script>

<Node
	kind="TopAppBar"
	props={{ ...props, back: !!onBack, items: named.items, leadingItems: named.leadingItems }}
	{modifiers}
	onpress={(event) => named.found.get(event.detail.id)?.()}
	onback={() => onBack?.()}
/>
