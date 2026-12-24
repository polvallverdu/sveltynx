<script lang="ts">
	import * as Clipboard from '@sveltynx/clipboard';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Image, View } from '@sveltynx/kit/components';
	import { equal, fails } from '#lib/checks.ts';

	// A red square of 2 × 2.
	const SQUARE =
		'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGO4IycHRAwQCgAhpgRhTxp8CQAAAABJRU5ErkJggg==';
	let typed = $state('');
	let picture = $state('');
	async function paste() {
		typed = await Clipboard.getStringAsync();
		console.info(`CHECK NOTE pasted ${JSON.stringify(typed)}`);
	}
	const isAndroid = device.platform === 'android';

	const checks = {
		'keeps text': async () => {
			for (const text of ['Hello', 'café 🔑\nsecond line', ' ']) {
				equal(await Clipboard.setStringAsync(text), true);
				equal(await Clipboard.getStringAsync(), text);
				equal(await Clipboard.hasStringAsync(), true);
			}
			equal(await Clipboard.hasImageAsync(), false);
			equal(await Clipboard.getImageAsync({ format: 'png' }), null);
		},
		'keeps HTML, and its plain text': async () => {
			await Clipboard.setStringAsync('<p>Hello <b>you</b></p>', { inputFormat: 'html' });
			equal((await Clipboard.getStringAsync()).trim(), 'Hello you');
			const html = await Clipboard.getStringAsync({ preferredFormat: 'html' });
			if (!html.includes('<b>you</b>')) throw new Error(html);
		},
		'keeps a secret': async () => {
			await Clipboard.setStringAsync('secret', { android: { isSensitive: true } });
			equal(await Clipboard.getStringAsync(), 'secret');
		},
		'keeps a picture': async () => {
			await Clipboard.setImageAsync(SQUARE);
			equal(await Clipboard.hasImageAsync(), true);
			const png = await Clipboard.getImageAsync({ format: 'png' });
			equal(png?.size, { width: 2, height: 2 });
			equal(png?.data.startsWith('data:image/png;base64,iVBOR'), true);
			const jpeg = await Clipboard.getImageAsync({ format: 'jpeg', jpegQuality: 0.5 });
			equal(jpeg?.data.startsWith('data:image/jpeg;base64,/9j/'), true);
			picture = png?.data ?? '';
			await fails(() => Clipboard.setImageAsync('bm90IGEgcGljdHVyZQ=='), /picture|image/i);
		},
		'keeps a link, or says it cannot': async () => {
			if (isAndroid) return fails(() => Clipboard.setUrlAsync('https://svelte.dev'), /keeps links as text/);
			await Clipboard.setUrlAsync('https://svelte.dev');
			equal(await Clipboard.hasUrlAsync(), true);
			equal(await Clipboard.getUrlAsync(), 'https://svelte.dev');
		},
		'tells what was copied': async () => {
			const heard: unknown[] = [];
			const subscription = Clipboard.addClipboardListener((event) => heard.push(event.contentTypes));
			const wait = () => new Promise((done) => setTimeout(done, 400));
			await Clipboard.setStringAsync('one');
			await wait();
			await Clipboard.setImageAsync(SQUARE);
			await wait();
			equal(heard, [['plain-text'], ['image']]);
			subscription.remove();
			await Clipboard.setStringAsync('two');
			await wait();
			equal(heard.length, 2);
		}
	};
</script>

<Checks title="clipboard" {checks}>
	<input class="h-12 rounded-lg border border-border px-3 text-foreground" placeholder="Type or paste" bind:value={typed} />
	<View class="flex flex-row gap-3">
		<Button class="flex-1" ontap={() => Clipboard.setStringAsync(typed)}>Copy</Button>
		<Button class="flex-1" variant="outline" ontap={paste}>
			Paste
		</Button>
	</View>
	{#if picture}<Image src={picture} class="h-12 w-12" />{/if}
</Checks>
