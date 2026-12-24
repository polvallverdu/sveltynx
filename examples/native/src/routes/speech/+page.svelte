<script lang="ts">
	import * as Speech from '@sveltynx/speech';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails, later, waitFor } from '#lib/checks.ts';

	let said = $state('');
	const note = (text: string) => {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	};
	let voices: Speech.Voice[] = [];

	/** Reads a text, and tells what the callbacks said. */
	function read(text: string, options: Speech.SpeechOptions = {}) {
		const events: string[] = [];
		Speech.speak(text, {
			...options,
			onStart: () => events.push('start'),
			onBoundary: ({ charIndex, charLength }: Speech.NativeBoundaryEvent) => events.push(`boundary ${charIndex} ${charLength}`),
			onDone: () => events.push('done'),
			onStopped: () => events.push('stopped'),
			onError: (error) => events.push(`error ${error.message}`)
		});
		return events;
	}

	const checks = {
		'tells the longest text': () => equal(Speech.maxSpeechInputLength > 100 && (device.platform === 'ios' || Speech.maxSpeechInputLength < 1e6), true),
		'lists the voices': async () => {
			voices = await Speech.getAvailableVoicesAsync();
			note(`voices ${voices.length} ${JSON.stringify(voices[0])}`);
			for (const voice of voices) {
				equal(Object.keys(voice).sort(), ['identifier', 'language', 'name', 'quality']);
				equal(Object.values(Speech.VoiceQuality).includes(voice.quality), true);
			}
		},
		'is not speaking at first': async () => equal(await Speech.isSpeakingAsync(), false),
		'reads a text': async () => {
			const events = read('Hello from Sveltynx.', { language: 'en-US', rate: 1.5, pitch: 1.2, volume: 0.5 });
			await waitFor('the end', () => events.some((event) => /^(done|error)/.test(event)), 20_000);
			note(`events ${JSON.stringify(events)}`);
			equal(events.filter((event) => /error/.test(event)), []);
			equal(events[0], 'start');
			equal(events.at(-1), 'done');
			equal(await Speech.isSpeakingAsync(), false);
		},
		'stops a text': async () => {
			const events = read('One text that goes on for long enough that there is time to stop it. '.repeat(5));
			await waitFor('the start', () => events.includes('start'), 20_000);
			equal(await Speech.isSpeakingAsync(), true);
			await Speech.stop();
			await waitFor('the stop', () => events.includes('stopped'), 5000);
			await later(300);
			equal(events.includes('done'), false);
			equal(await Speech.isSpeakingAsync(), false);
		},
		'reads a text after another': async () => {
			if (device.platform === 'ios') return;
			const first = read('First.');
			const second = read('Second.');
			await waitFor('both', () => first.includes('done') && second.includes('done'), 30_000);
			equal([first.at(-1), second[0], second.at(-1)], ['done', 'start', 'done']);
		},
		'refuses a text that is too long': async () => {
			if (device.platform === 'ios') return;
			const events = read('x'.repeat(Speech.maxSpeechInputLength + 1));
			await waitFor('the error', () => events.length > 0);
			equal(/error .*too long/.test(events[0] ?? ''), true);
		},
		'cannot pause on Android': async () => {
			if (device.platform !== 'android') return;
			await fails(() => Speech.pause(), /not available/);
			await fails(() => Speech.resume(), /not available/);
		}
	};
</script>

<Checks title="speech" {checks}>
	<Button variant="outline" ontap={() => read('This is Sveltynx speaking.')}>Speak</Button>
	<Button variant="outline" ontap={() => Speech.stop()}>Stop</Button>
	<Text class="text-foreground">{said}</Text>
</Checks>
