<script>
	import { flushSync, untrack } from 'svelte';
	import { device } from 'sveltynx/device';
	import { listChange } from './changes.js';
	import { Row } from './row.svelte.js';

	let {
		items,
		key = (item, index) => item?.id ?? index,
		row,
		header,
		estimatedHeight = 64,
		onend,
		class: className = '',
		style
	} = $props();

	let rows = $state.raw([]);
	let change = $state.raw();
	// What the engine was told of. `all` can be ahead of it, while the page waits for something.
	let shown = [];
	let given = [];
	let inUse = new Map();
	let free = [];
	/** Whether rows wait for an `await`. The engine wants a row at once, so it may not wait for one. */
	let awaits = false;

	// The header scrolls with the rows, so it is one of them.
	const HEADER = 'sveltynx:header';
	const all = $derived(header ? [HEADER, ...items] : items);
	const keyOf = (item, index) => (item === HEADER ? HEADER : `${key(item, header ? index - 1 : index)}`);

	const fill = (target, index) => {
		target.item = given[index];
		target.index = header ? index - 1 : index;
		target.key = shown[index];
	};

	const source = {
		draw(index) {
			const name = shown[index];
			let found = inUse.get(name);
			if (!found) {
				// The header keeps its elements, since no other row looks like it.
				found = name === HEADER ? undefined : free.pop();
				if (!found) {
					found = new Row();
					rows = [...rows, found];
				}
				inUse.set(name, found);
				// Svelte would keep the old item until the new one is ready. A row made again shows neither.
				if (awaits) found.round++;
			}
			fill(found, index);
			flushSync();
			if (!awaits && found.drawn !== found.key) {
				// A boundary in the row waits, with the old item still in it, and whatever else changes in
				// this row waits with it. Another one takes its place, and from now on rows are made again.
				awaits = true;
				const stuck = found;
				found = new Row();
				rows = [...rows.filter((other) => other !== stuck), found];
				inUse.set(name, found);
				fill(found, index);
				flushSync();
			}
			return found.node;
		},
		release(item) {
			const found = rows.find(({ node }) => node === item);
			if (!found || found.key === HEADER) return;
			if (inUse.get(found.key) === found) inUse.delete(found.key);
			if (!free.includes(found)) free.push(found);
		}
	};

	$effect.pre(() => {
		const next = all.map(keyOf);
		untrack(() => {
			const { removeAction, insertAction } = listChange(shown, next);
			shown = next;
			given = all;
			next.forEach((name, index) => {
				const found = inUse.get(name);
				if (found) fill(found, index);
			});
			if (!removeAction.length && !insertAction.length) return;
			change = {
				removeAction,
				insertAction: insertAction.map(({ position, key }) => ({
					position,
					type: 'list-item',
					'item-key': key,
					'estimated-main-axis-size-px': estimatedHeight,
					'full-span': true
				})),
				updateAction: []
			};
		});
	});
	// Rows can get lower with a wider window. The engine measures them again, and fills what that
	// leaves empty only when the list itself changes.
	const size = $derived(`${device.window.width} ${device.window.height}`);
	let list;
	let isFirst = true;
	$effect(() => {
		void size;
		if (isFirst) {
			isFirst = false;
			return;
		}
		const timer = setTimeout(() => {
			// The same value once more, which has the engine look for empty space.
			__SetAttribute(list.native, 'span-count', 1);
			__FlushElementTree();
		}, 50);
		return () => clearTimeout(timer);
	});
</script>

<!-- `rows` goes first: the engine can ask for rows as soon as it has `update-list-info`. -->
<list
	{@attach (node) => {
		list = node;
	}}
	rows={source}
	class={className}
	{style}
	scroll-orientation="vertical"
	list-type="single"
	span-count={1}
	lower-threshold-item-count={5}
	preload-buffer-count={device.platform === 'ios' && device.keyboard ? Math.ceil(360 / estimatedHeight) : undefined}
	onscrolltolower={() => onend?.()}
	update-list-info={change}
>
	{#each rows as current (current)}
		<list-item
			item-key={current.key}
			full-span
			{@attach (node) => {
				current.node = node;
			}}
			{@attach () => {
				current.drawn = current.key;
			}}
		>
			{#key current.round}
				<svelte:boundary>
					{#if current.key === HEADER}
						{@render header()}
					{:else if current.item !== undefined}
						{@render row(current.item, current.index)}
					{/if}
					{#snippet pending()}
						<!-- With no height, the engine would ask for every row to fill the list. -->
						<view {@attach () => void (awaits = true)} style="height: {estimatedHeight}px" />
					{/snippet}
				</svelte:boundary>
			{/key}
		</list-item>
	{/each}
</list>
