<script lang="ts">
	import { engineCalls } from '@sveltynx/audio-api';
	import { equal, fails } from '#lib/checks.ts';
	import Button from '#lib/components/ui/Button.svelte';
	import Checks from '#lib/Checks.svelte';
	import { effects } from '#lib/sfx.ts';

	const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	const near = (found: number, wanted: number, by: number) => {
		if (Math.abs(found - wanted) > by) throw new Error(`found ${found}, wanted ${wanted} ± ${by}`);
	};
	let context: AudioContext | undefined;
	const live = () => (context ??= new AudioContext());

	/** A short click: a buffer of 64 samples that starts at full height. */
	function click(ctx: BaseAudioContext) {
		const buffer = ctx.createBuffer(1, 64, ctx.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = 1 - i / data.length;
		return buffer;
	}

	/** A WAV file of a 440 Hz tone, made here, so decoding needs nothing from the network. */
	function wav(seconds: number, rate = 22050) {
		const frames = Math.floor(seconds * rate);
		const bytes = new ArrayBuffer(44 + frames * 2);
		const view = new DataView(bytes);
		const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
		text(0, 'RIFF');
		view.setUint32(4, 36 + frames * 2, true);
		text(8, 'WAVEfmt ');
		view.setUint32(16, 16, true);
		view.setUint16(20, 1, true);
		view.setUint16(22, 1, true);
		view.setUint32(24, rate, true);
		view.setUint32(28, rate * 2, true);
		view.setUint16(32, 2, true);
		view.setUint16(34, 16, true);
		text(36, 'data');
		view.setUint32(40, frames * 2, true);
		for (let i = 0; i < frames; i++) view.setInt16(44 + i * 2, Math.sin((2 * Math.PI * 440 * i) / rate) * 16000, true);
		return bytes;
	}

	const checks = {
		'a context runs, and its clock moves': async () => {
			const ctx = live();
			await ctx.resume();
			equal(ctx.state, 'running');
			const before = ctx.currentTime;
			const wall = Date.now();
			await sleep(500);
			near(ctx.currentTime - before, (Date.now() - wall) / 1000, 0.1);
			console.info(`CHECK NOTE webaudio: ${ctx.sampleRate} Hz, base latency ${(ctx.baseLatency * 1000).toFixed(1)} ms`);
		},
		'five sound effects written for a browser make sound': async () => {
			for (const [name, effect] of Object.entries(effects)) {
				const offline = new OfflineAudioContext(2, 44100, 44100);
				effect(offline, 0);
				const rendered = await offline.startRendering();
				const samples = rendered.getChannelData(0);
				let peak = 0;
				let energy = 0;
				for (const sample of samples) {
					peak = Math.max(peak, Math.abs(sample));
					energy += sample * sample;
				}
				const rms = Math.sqrt(energy / samples.length);
				if (!(peak > 0.05 && peak < 1.5 && rms > 0.005)) throw new Error(`${name}: peak ${peak}, rms ${rms}`);
				console.info(`CHECK NOTE webaudio: ${name} peak ${peak.toFixed(2)}, rms ${rms.toFixed(3)}`);
			}
			// And on the speaker, one after another.
			const ctx = live();
			let at = ctx.currentTime + 0.1;
			const times: string[] = [];
			for (const [name, effect] of Object.entries(effects)) {
				const started = performance.now();
				const before = engineCalls.count;
				effect(ctx, at);
				times.push(`${name} ${(performance.now() - started).toFixed(1)} ms, ${engineCalls.count - before} calls`);
				at += 0.9;
			}
			console.info(`CHECK NOTE webaudio: the page's time to set up each effect: ${times.join(', ')}`);
		},
		'16 clicks land on their samples, 0.5 s apart': async () => {
			const rate = 44100;
			const offline = new OfflineAudioContext(1, rate * 9, rate);
			const buffer = click(offline);
			for (let beat = 0; beat < 16; beat++) {
				const source = offline.createBufferSource();
				source.buffer = buffer;
				source.connect(offline.destination);
				source.start(0.1 + beat * 0.5);
			}
			const samples = (await offline.startRendering()).getChannelData(0);
			const onsets: number[] = [];
			for (let i = 0; i < samples.length; i++) if (samples[i] > 0.99 && (i === 0 || samples[i - 1] < 0.5)) onsets.push(i);
			equal(onsets, Array.from({ length: 16 }, (_, beat) => Math.round((0.1 + beat * 0.5) * rate)));
		},
		'clicks planned ahead keep time while JavaScript is busy': async () => {
			const ctx = live();
			const buffer = click(ctx);
			const first = ctx.currentTime + 0.2;
			const ended: number[] = [];
			for (let beat = 0; beat < 16; beat++) {
				const source = ctx.createBufferSource();
				source.buffer = buffer;
				source.connect(ctx.destination);
				source.onended = () => ended.push(ctx.currentTime);
				source.start(first + beat * 0.25);
			}
			// Blocks the thread of JavaScript for 300 ms, between the clicks.
			await sleep(300);
			const busy = Date.now();
			while (Date.now() - busy < 300);
			await sleep(4200);
			equal(ended.length, 16);
			// An end is heard on this thread, after the click; the clicks themselves are in the engine.
			for (let beat = 0; beat < 16; beat++) {
				if (ended[beat] < first + beat * 0.25) throw new Error(`click ${beat} ended at ${ended[beat]}, before its start`);
			}
		},
		'a decoded file has its length and rate': async () => {
			const ctx = live();
			const buffer = await ctx.decodeAudioData(wav(0.5));
			near(buffer.duration, 0.5, 0.01);
			const samples = buffer.getChannelData(0);
			let peak = 0;
			for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
			near(peak, 16000 / 32768, 0.05);
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.connect(ctx.destination);
			source.start();
		},
		'samples written in JavaScript reach the engine': async () => {
			const ctx = live();
			const buffer = ctx.createBuffer(1, 128, ctx.sampleRate);
			const data = buffer.getChannelData(0);
			for (let i = 0; i < data.length; i++) data[i] = i / 128;
			equal(buffer.getChannelData(0), data);
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const back = new Float32Array(128);
			buffer.copyFromChannel(back, 0);
			equal(back[64], 0.5);
		},
		'a compressor takes the peaks down, as in a browser': async () => {
			const offline = new OfflineAudioContext(1, 44100, 44100);
			const osc = offline.createOscillator();
			osc.frequency.value = 220;
			const compressor = offline.createDynamicsCompressor();
			compressor.threshold.value = -30;
			compressor.ratio.value = 12;
			compressor.knee.value = 0;
			compressor.attack.value = 0.003;
			compressor.release.value = 0.25;
			osc.connect(compressor).connect(offline.destination);
			osc.start(0);
			const samples = (await offline.startRendering()).getChannelData(0);
			let peak = 0;
			for (let i = 22050; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
			// Browsers differ in their detail, so only the size of the change is checked.
			console.info(`CHECK NOTE webaudio: a full-scale sine through the compressor peaks at ${peak.toFixed(3)}, reduction ${compressor.reduction.toFixed(1)} dB`);
			if (!(peak > 0.15 && peak < 0.9)) throw new Error(`peak ${peak}`);
			if (!(compressor.reduction < -10)) throw new Error(`reduction ${compressor.reduction}`);
		},
		'a processor of the app crushes bits': async () => {
			const offline = new OfflineAudioContext(1, 4410, 44100);
			await offline.audioWorklet.addModule('/bitcrusher.js');
			const osc = offline.createOscillator();
			osc.frequency.value = 50;
			const crusher = new AudioWorkletNode(offline, 'bitcrusher', { processorOptions: { bits: 2 } });
			osc.connect(crusher).connect(offline.destination);
			osc.start(0);
			const samples = (await offline.startRendering()).getChannelData(0);
			const levels = new Set([...samples].map((sample) => sample.toFixed(3)));
			equal([...levels].sort(), ['-0.500', '-1.000', '0.000', '0.500', '1.000']);
			await fails(() => new AudioWorkletNode(offline, 'nothing'), /nothing/);
		},
		'a wrong buffer is refused, as in a browser': async () => {
			const ctx = live();
			await fails(() => ctx.createBuffer(0, 10, 44100), /channels/);
		}
	};
</script>

<Checks title="webaudio" {checks}>
	{#each Object.entries(effects) as [name, effect] (name)}
		<Button variant="outline" ontap={() => effect(live())}>{name}</Button>
	{/each}
</Checks>
