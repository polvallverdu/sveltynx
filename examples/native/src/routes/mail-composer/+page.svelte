<script lang="ts">
	import { File, Paths } from '@sveltynx/file-system';
	import * as MailComposer from '@sveltynx/mail-composer';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails } from '#lib/checks.ts';

	let said = $state('Nothing written yet');
	const note = async (name: string, body: () => Promise<unknown>) => {
		try {
			said = `${name}: ${JSON.stringify(await body())}`;
		} catch (error) {
			said = `${name}: ${error}`;
		}
		console.info(`CHECK NOTE ${said}`);
	};
	const attachment = () => {
		const file = new File(Paths.cache, 'a note ü.txt');
		file.writeSync('Written from Sveltynx');
		return file.uri;
	};

	const checks = {
		'reports unavailable mail services on iOS': async () => {
			if (device.platform !== 'ios' || await MailComposer.isAvailableAsync()) return;
			await fails(() => MailComposer.composeAsync({}), /Mail services are unavailable/);
		},
		'tells if there is a mail app': async () => {
			const available = await MailComposer.isAvailableAsync();
			console.info(`CHECK NOTE available ${available}`);
			equal(typeof available, 'boolean');
		},
		'lists the mail apps': async () => {
			const clients = MailComposer.getClients();
			console.info(`CHECK NOTE clients ${JSON.stringify(clients)}`);
			equal(Array.isArray(clients), true);
			equal(clients.every((client) => typeof client.label === 'string'), true);
			if (device.platform === 'android') {
				equal(clients.every((client) => typeof client.packageName === 'string'), true);
				equal(clients.length > 0, await MailComposer.isAvailableAsync());
			} else if (device.platform === 'ios') {
				equal(clients.every((client) => typeof client.url === 'string' && client.url.endsWith('://')), true);
			}
		},
		'refuses an attachment that is not there': async () => {
			if (device.platform !== 'android' || !(await MailComposer.isAvailableAsync())) return;
			await fails(
				() => MailComposer.composeAsync({ attachments: [new File(Paths.cache, 'nope.txt').uri] }),
				/nope\.txt/
			);
		}
	};
</script>

<Checks title="mail-composer" {checks}>
	<Text>{said}</Text>
	<Button
		ontap={() =>
			note('mail', () =>
				MailComposer.composeAsync({
					recipients: ['to@example.com'],
					ccRecipients: ['cc@example.com'],
					bccRecipients: ['bcc@example.com'],
					subject: 'From Sveltynx',
					body: 'Hello,\nthis is a test.'
				})
			)}
	>
		Write an email
	</Button>
	<Button
		ontap={() =>
			note('mail with a file', () =>
				MailComposer.composeAsync({ subject: 'A file', body: '<b>Bold</b>', isHtml: true, attachments: [attachment()] })
			)}
	>
		Write an email with a file
	</Button>
</Checks>
