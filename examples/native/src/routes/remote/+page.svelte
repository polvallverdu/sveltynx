<!-- SvelteKit's remote functions, which shop.remote.ts has. The checks also tap and type for you. -->
<script lang="ts">
	import { isHttpError } from '@sveltejs/kit';
	import { Button, Switch, Text, View } from '@sveltynx/kit/components';
	import { page } from '$app/state';
	import { refreshAll } from '$app/navigation';
	import { device } from 'sveltynx/device';
	import { tick } from 'svelte';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails, later, waitFor } from '#lib/checks.ts';
	import { Money } from '#lib/money.ts';
	import Stock from './Stock.svelte';
	import {
		add, addItem, breakIt, getAbout, getCalls, getClock, getItem, getItems, getPrice, getRequest,
		getStock, rename, renameItem, sendFile, start
	} from './shop.remote.ts';

	let ready = $state(false);
	let items = $derived(ready ? getItems() : undefined);
	/** The one that is asked for with `await` in the markup. */
	let wanted = $state(1);
	let shown = $state({ name: '', stock: '' });
	let file = $state<File>();
	let gift = $state(false);

	const names = () => items?.current?.map((item) => item.name).join(', ');
	const calls = async () => {
		const found = getCalls();
		await found.refresh();
		return { ...(await found) };
	};
	const status = async (body: () => PromiseLike<unknown>) => {
		try {
			await body();
		} catch (error) {
			if (isHttpError(error)) return [error.status, error.body.message];
			throw error;
		}
	};
	const fill = async (values: { name: string; count: number }) => {
		addItem.fields.name.set(values.name);
		addItem.fields.count.set(values.count);
		// The form reads its fields, which have the values a moment later.
		await tick();
	};

	const checks = {
		'a command runs on the server, which knows where it comes from': async () => {
			const { origin } = await start();
			equal(origin, page.url.origin);
			ready = true;
			await waitFor('the list', () => names() === 'Bread');
		},
		'a query sees the cookies, and dates arrive as dates': async () => {
			equal((await getRequest()).cookie, 'open');
			equal((await getItems())[0]?.added instanceof Date, true);
		},
		'the same query is asked for once': async () => {
			await Promise.all([getItems(), getItems(), getItems()]);
			equal((await calls()).getItems, 1);
		},
		'an argument and a type of the app': async () => {
			const { of, price } = await getPrice({ of: 'Bread' });
			equal([of, price instanceof Money, String(price)], ['Bread', true, '12.50 EUR']);
		},
		'await in the markup keeps the old one until the new one is there': async () => {
			await waitFor('the item', () => shown.name === 'Bread');
			await add('Milk');
			wanted = 2;
			await waitFor('the new item', () => shown.name === 'Milk');
		},
		'a command brings the query it changed in its own answer': async () => {
			const before = (await calls()).getItems;
			equal(names(), 'Bread, Milk');
			await add('Eggs');
			// The answer of the command had it, so there is nothing to wait for.
			equal(names(), 'Bread, Milk, Eggs');
			equal((await calls()).getItems, before + 1);
		},
		'an override shows at once, and goes when the command is done': async () => {
			const done = rename({ id: 1, name: 'Rye' }).updates(
				getItems().withOverride((all) => all.map((item) => (item.id === 1 ? { ...item, name: 'Rye' } : item)))
			);
			await later(30);
			equal([names(), rename.pending], ['Rye, Milk, Eggs', 1]);
			equal(await done, true);
			await getItems().refresh();
			equal([names(), rename.pending], ['Rye, Milk, Eggs', 0]);
		},
		'queries of one turn go together': async () => {
			await waitFor('the stock', () => shown.stock.split(' ').length === 3);
			equal(shown.stock, '10/3 20/3 30/3');
			equal((await calls()).getStock, 1);
			equal(await status(() => getStock(-1)), [400, 'Not a number of an item']);
		},
		'errors have the status and the words of the server': async () => {
			equal(await status(() => getItem(99)), [404, 'There is no such item']);
			equal(await status(() => breakIt()), [418, 'It broke, as asked']);
		},
		'a function that was made while building': async () => equal(await getAbout(), 'Made with 16 letters'),
		'refreshAll asks for what is on the screen again': async () => {
			const before = (await calls()).getItems;
			await refreshAll();
			equal((await calls()).getItems, before + 1);
		},
		'and not for what only a function asked for': async () => {
			if (device.platform === 'web') return;
			await getStock(4);
			await refreshAll();
			equal(shown.stock, '10/3 20/3 30/3');
		},
		'query.live says that it is not on the phone': async () => {
			if (device.platform !== 'web') await fails(() => getClock(), /does not work on the phone/);
		},
		'a form shows what the server says is wrong': async () => {
			await fill({ name: ' ', count: 0 });
			equal(await addItem.submit(), false);
			const { fields } = addItem;
			equal([fields.name.issues()?.[0]?.message, fields.count.issues()?.[0]?.message], ['Write a name', 'At least one']);
			await fill({ name: 'Nothing', count: 1 });
			await addItem.submit();
			equal(fields.allIssues()?.map((issue) => issue.message), ['The shop does not have that']);
		},
		'a form sends its fields with their types, and the lists change': async () => {
			await fill({ name: 'Jam é 🍓', count: 3 });
			gift = true;
			await tick();
			equal(await addItem.submit(), true);
			const { item } = addItem.result ?? {};
			equal([item?.name, item?.count, item?.gift], ['Jam é 🍓', 3, true]);
			equal(addItem.fields.allIssues()?.length ?? 0, 0);
			await waitFor('the list', () => names()?.endsWith('Jam é 🍓'));
		},
		'forms with a key know their row': async () => {
			const row = renameItem.for(2);
			row.fields.name.set('Oat milk');
			await later(50);
			equal(await row.submit(), true);
			await waitFor('the list', () => names()?.includes('Oat milk'));
		},
		'a form asks for a file': async () => {
			sendFile.fields.title.set('A photo');
			equal(await sendFile.submit(), false);
			equal(sendFile.fields.file.issues()?.[0]?.message, 'Choose a file');
		},
		'a form sends a file': async () => {
			if (device.platform === 'web') return;
			const { File, Paths } = await import('@sveltynx/file-system');
			const made = new File(Paths.cache, 'remote é.txt');
			made.writeSync('Hello\n'.repeat(1000));
			file = made as never;
			sendFile.fields.file.set(made as never);
			await later(50);
			equal(await sendFile.submit(), true);
			const { md5, ...result } = sendFile.result ?? {};
			equal(result, { title: 'A photo', name: 'remote é.txt', type: 'text/plain', size: 6000 });
			equal(md5, made.md5);
			made.delete();
		}
	};
</script>

<Checks title="remote" {checks}>
	{#if items}
		<Text class="text-foreground">{names() ?? 'Loading'}</Text>
		<svelte:boundary>
			{@const item = await getItem(wanted)}
			<Text class="text-foreground" {@attach () => void (shown.name = item.name)}>Item {item.id}: {item.name}</Text>
			{#snippet pending()}<Text class="text-muted-foreground">Waiting for the item</Text>{/snippet}
			{#snippet failed(error)}<Text class="text-destructive">{(error as Error).message}</Text>{/snippet}
		</svelte:boundary>
		<Stock ids={[1, 2, 3]} onstock={(text) => (shown.stock = text)} />
	{/if}
	<form {...addItem} class="flex flex-col gap-2">
		<input {...addItem.fields.name.as('text')} placeholder="Name" class="h-12 rounded-lg border border-input px-3 text-foreground" />
		{#each addItem.fields.name.issues() as issue (issue.message)}<Text class="text-destructive">{issue.message}</Text>{/each}
		<input {...addItem.fields.count.as('number')} placeholder="How many" class="h-12 rounded-lg border border-input px-3 text-foreground" />
		{#each addItem.fields.count.issues() as issue (issue.message)}<Text class="text-destructive">{issue.message}</Text>{/each}
		<Switch name={addItem.fields.gift.as('checkbox').name} label="A gift" bind:checked={gift} />
		<Button type="submit" disabled={addItem.pending > 0}>Add</Button>
	</form>
	{@const row = renameItem.for(2)}
	<form {...row} class="flex flex-col gap-2">
		<input {...row.fields.name.as('text')} placeholder="A new name for the second" class="h-12 rounded-lg border border-input px-3 text-foreground" />
		<Button type="submit" variant="outline">Rename</Button>
	</form>
	<form {...sendFile} enctype="multipart/form-data" class="flex flex-col gap-2">
		<input {...sendFile.fields.title.as('text')} placeholder="Title of the file" class="h-12 rounded-lg border border-input px-3 text-foreground" />
		<input {...sendFile.fields.file.as('file')} class="text-foreground" />
		<Button type="submit" variant="outline">Send {file?.name ?? 'a file'}</Button>
	</form>
	<View class="flex flex-row gap-2"><Button variant="outline" href="/remote/screens">Lists and redirects</Button></View>
</Checks>
