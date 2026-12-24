<!-- The first list of a page that opens with the app is the hard one: the engine asks for its rows first. -->
<script lang="ts">
	import { List, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import { equal } from '#lib/checks.ts';

	type Item = { id: string; name: string };
	const plain: Item[] = [{ id: 'a', name: 'plain a' }, { id: 'b', name: 'plain b' }];
	const kept = $state<Item[]>([{ id: 'a', name: 'state a' }, { id: 'b', name: 'state b' }]);
	const some = $derived(kept.filter(({ id }) => id !== 'a'));

	/** The names drawn in each list. */
	const drawn: Record<string, Set<string>> = { plain: new Set(), kept: new Set(), some: new Set() };
	const draw = (list: string, name: string) => {
		drawn[list].add(name);
		return name;
	};
	const wait = () => new Promise((done) => setTimeout(done, 500));
	const names = (list: string) => [...drawn[list]].sort();

	const checks = {
		'draws a plain array': async () => {
			await wait();
			equal(names('plain'), ['plain a', 'plain b']);
		},
		'draws an array in $state': () => equal(names('kept'), ['state a', 'state b']),
		'draws what is derived from one': () => equal(names('some'), ['state b']),
		'draws what is added later': async () => {
			kept.push({ id: 'c', name: 'state c' });
			await wait();
			equal(names('kept'), ['state a', 'state b', 'state c']);
			equal(names('some'), ['state b', 'state c']);
		},
		'draws a row again when its item changes': async () => {
			kept[1].name = 'state b, changed';
			await wait();
			equal(names('kept').includes('state b, changed'), true);
		}
	};
</script>

<Checks title="list" {checks}>
	{#each [['plain', plain], ['kept', kept], ['some', some]] as [string, Item[]][] as [list, items] (list)}
		<List {items} class="h-24 w-full rounded-xl bg-secondary" estimatedHeight={24}>
			{#snippet row(item: Item)}<Text class="text-foreground">{draw(list, item.name)}</Text>{/snippet}
		</List>
	{/each}
</Checks>
