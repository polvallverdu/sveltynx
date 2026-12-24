<!-- `await` in components: what each part shows is read from what it draws. -->
<script lang="ts">
	import { Button, List, Text, View } from '@sveltynx/kit/components';
	import { goto } from '$app/navigation';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal, later, waitFor } from '#lib/checks.ts';
	import { answer, opened } from '#lib/async.ts';
	import type { PageProps } from './$types';
	import Later from './Later.svelte';

	let { data }: PageProps = $props();
	let n = $state(0);
	let tries = $state(0);
	let isLate = $state(false);
	/** What was drawn, by the name of its part. */
	const seen: Record<string, string[]> = {};
	const draw = (part: string, text: string) => () => {
		seen[part] = [...(seen[part] ?? []), text];
	};
	const last = (part: string) => seen[part]?.at(-1);
	let retry = () => {};

	const load = async () => {
		await later(100);
		if (tries++ === 0) throw new Error('no luck');
		return 'luck';
	};
	const rows = Array.from({ length: 200 }, (_, id) => ({ id }));
	let drawn = 0;

	const checks = {
		'a boundary shows pending, and then what came': async () => {
			await waitFor('the value', () => last('value') === '0: zero');
			equal(seen.pending, ['wait']);
		},
		'the old value stays until the new one is there': async () => {
			n = 1;
			await later(100);
			equal([last('value'), last('busy')], ['0: zero', 'busy']);
			await waitFor('the new value', () => last('value') === '1: one');
			await waitFor('the end of the wait', () => last('busy') === 'idle');
		},
		'a boundary shows failed, and tries again': async () => {
			// The server and the app hide what an error says, unless handleError in the hooks tells it.
			await waitFor('the error', () => last('retry') === 'Internal Error');
			retry();
			await waitFor('the value', () => last('retry') === 'luck');
		},
		'a component awaits at its top': async () => {
			isLate = true;
			await waitFor('the component', () => last('late') === 'there');
		},
		'rows of a list wait each by itself': async () => {
			await waitFor('some rows', () => drawn > 3);
			if (device.platform !== 'web' && drawn > 40) throw new Error(`the list drew ${drawn} rows at once`);
		},
		'a promise of a load on the server': async () => equal(await data.promised, 'kept'),
		'a page that awaits opens when it is ready': async () => {
			if (device.platform === 'web') return;
			const start = Date.now();
			await goto('/async/slow');
			const [took, shown] = [Date.now() - start, opened.slow - start];
			if (took < 590 || shown < 590) throw new Error(`it opened after ${shown} ms, and goto after ${took} ms`);
			await later(600);
			history.back();
			await later(500);
		}
	};
</script>

<Checks title="async" {checks}>
	<svelte:boundary>
		{@const value = `${n}: ${await answer(['zero', 'one'][n] ?? 'many')}`}
		<Text class="text-foreground" {@attach draw('value', value)}>{value}</Text>
		<Text class="text-muted-foreground" {@attach draw('busy', $effect.pending() ? 'busy' : 'idle')}>{$effect.pending() ? 'busy' : 'idle'}</Text>
		{#snippet pending()}<Text class="text-muted-foreground" {@attach draw('pending', 'wait')}>wait</Text>{/snippet}
	</svelte:boundary>
	<svelte:boundary>
		{@const value = await load()}
		<Text class="text-foreground" {@attach draw('retry', value)}>{value}</Text>
		{#snippet pending()}<Text class="text-muted-foreground">wait</Text>{/snippet}
		{#snippet failed(error, reset)}
			<Text class="text-destructive" {@attach () => {
				retry = reset;
				draw('retry', (error as Error).message)();
			}}>{(error as Error).message}</Text>
		{/snippet}
	</svelte:boundary>
	{#if isLate}
		<svelte:boundary>
			<Later word="there" />
			<View {@attach draw('late', 'there')} />
			{#snippet pending()}<Text class="text-muted-foreground">wait</Text>{/snippet}
		</svelte:boundary>
	{/if}
	<View class="h-48 rounded-lg border border-border">
		<List items={rows} class="h-full" estimatedHeight={40}>
			{#snippet row({ id })}
				<Text class="px-3 py-2 text-foreground" {@attach () => void drawn++}>Row {await answer(id)}</Text>
			{/snippet}
		</List>
	</View>
	<View class="flex flex-row gap-2">
		<Button variant="outline" ontap={() => n++}>Next</Button>
		<Button variant="outline" href="/async/slow">Slow</Button>
		<Button variant="outline" href="/async/fails">Fails</Button>
	</View>
</Checks>
