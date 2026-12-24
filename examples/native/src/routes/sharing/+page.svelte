<script lang="ts">
	import { File, Paths } from '@sveltynx/file-system';
	import * as Sharing from '@sveltynx/sharing';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails } from '#lib/checks.ts';

	let said = $state('Nothing shared yet');
	const note = async (name: string, body: () => Promise<unknown>) => {
		try {
			said = `${name}: ${JSON.stringify((await body()) ?? 'closed')}`;
		} catch (error) {
			said = `${name}: ${error}`;
		}
		console.info(`CHECK NOTE ${said}`);
	};
	const file = () => {
		const file = new File(Paths.cache, 'a note ü.txt');
		file.writeSync('Shared from Sveltynx');
		return file.uri;
	};

	// What another app shares with this one. Share from it while this page is open.
	const incoming = new Sharing.IncomingShare();
	$effect(() => {
		const shared = incoming.sharedPayloads;
		const resolved = incoming.resolvedSharedPayloads;
		console.info(
			`CHECK NOTE incoming ${JSON.stringify({ shared, resolved, isResolving: incoming.isResolving, error: incoming.error?.message ?? null })}`
		);
	});

	const checks = {
		'gives what was shared, or nothing': async () => {
			const shared = Sharing.getSharedPayloads();
			equal(Array.isArray(shared), true);
			equal(incoming.sharedPayloads, shared);
			if (shared.length) equal((await Sharing.getResolvedSharedPayloadsAsync()).length, shared.length);
		},
		'is there': async () => equal(await Sharing.isAvailableAsync(), true),
		'refuses what it cannot share': async () => {
			await fails(() => Sharing.shareAsync('https://svelte.dev'), /file/);
			await fails(() => Sharing.shareAsync(new File(Paths.cache, 'nope.txt').uri), /nope\.txt/);
			await fails(() => Sharing.Share.share({}), /needs a message or a url/);
		}
	};
</script>

<Checks title="sharing" {checks}>
	<Button ontap={() => note('file', () => Sharing.shareAsync(file(), { dialogTitle: 'Share a note' }))}>
		Share a file
	</Button>
	<Button
		variant="outline"
		ontap={() =>
			note('text', () =>
				Sharing.Share.share({ title: 'Svelte', message: 'Look at this', url: 'https://svelte.dev' })
			)}
	>
		Share text and a link
	</Button>
	<Text class="text-foreground">{said}</Text>
	<Text class="text-foreground">
		{incoming.isResolving
			? 'Reading what was shared…'
			: incoming.error
				? `Could not read the share: ${incoming.error.message}`
				: incoming.resolvedSharedPayloads.length
					? incoming.resolvedSharedPayloads
							.map((payload) => `${payload.shareType}: ${payload.originalName ?? payload.value}`)
							.join('\n')
					: 'Nothing shared with the app'}
	</Text>
	<Button variant="outline" ontap={() => incoming.clear()}>Forget what was shared</Button>
</Checks>
