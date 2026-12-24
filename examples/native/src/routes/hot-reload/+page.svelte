<!--
	Hot reload, by hand: run `sveltynx dev`, type here, tap "Second screen", then change `Label.svelte`
	and save. The label changes; the text, the count and both screens stay.
-->
<script lang="ts">
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal } from '#lib/checks.ts';
	import Label from './Label.svelte';
	import { loadedAt } from './state.ts';

	let typed = $state('');
	let count = $state(0);

	const checks = {
		'a component with a hot update draws as one without': async () => {
			equal(typeof Label, 'function');
		},
		'keeps what is typed': async () => {
			typed = 'kept';
			await Promise.resolve();
			equal(typed, 'kept');
			typed = '';
		}
	};
</script>

<Checks title="hot-reload" {checks}>
	<Text class="text-sm text-muted-foreground">Loaded at {loadedAt}</Text>
	<input class="h-12 rounded-lg border border-border px-3 text-foreground" placeholder="Type, then change Label.svelte" bind:value={typed} />
	<Button ontap={() => count++}>Tapped {count} times</Button>
	<Label from={loadedAt} />
	<Button href="/hot-reload/second" variant="outline">Second screen</Button>
</Checks>
