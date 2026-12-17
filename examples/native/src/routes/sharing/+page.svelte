<script lang="ts">
	import { File, Paths } from '@sveltynx/file-system';
	import * as Sharing from '@sveltynx/sharing';
	import Checks from '#lib/Checks.svelte';
	import Button from '#lib/components/ui/Button.svelte';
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

	const checks = {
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
	<text class="text-foreground">{said}</text>
</Checks>
