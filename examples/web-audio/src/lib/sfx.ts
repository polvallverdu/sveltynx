// Sound effects as an AI agent writes them for a browser: plain Web Audio, no imports. The same file
// plays in Chrome and, with @sveltynx/audio-api imported somewhere, on the phone.

export function coin(ctx: BaseAudioContext, at = ctx.currentTime) {
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "square";
	osc.frequency.setValueAtTime(988, at);
	osc.frequency.setValueAtTime(1319, at + 0.08);
	gain.gain.setValueAtTime(0.3, at);
	gain.gain.exponentialRampToValueAtTime(0.001, at + 0.4);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(at);
	osc.stop(at + 0.4);
}

export function laser(ctx: BaseAudioContext, at = ctx.currentTime) {
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(1800, at);
	osc.frequency.exponentialRampToValueAtTime(120, at + 0.25);
	gain.gain.setValueAtTime(0.25, at);
	gain.gain.linearRampToValueAtTime(0, at + 0.25);
	osc.connect(gain).connect(ctx.destination);
	osc.start(at);
	osc.stop(at + 0.25);
}

export function explosion(ctx: BaseAudioContext, at = ctx.currentTime) {
	const length = Math.floor(ctx.sampleRate * 0.8);
	const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
	const noise = ctx.createBufferSource();
	noise.buffer = buffer;
	const filter = ctx.createBiquadFilter();
	filter.type = "lowpass";
	filter.frequency.setValueAtTime(1200, at);
	filter.frequency.exponentialRampToValueAtTime(80, at + 0.8);
	const gain = ctx.createGain();
	gain.gain.value = 0.8;
	noise.connect(filter);
	filter.connect(gain);
	gain.connect(ctx.destination);
	noise.start(at);
}

export function jump(ctx: BaseAudioContext, at = ctx.currentTime) {
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	const pan = ctx.createStereoPanner();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(220, at);
	osc.frequency.exponentialRampToValueAtTime(880, at + 0.15);
	gain.gain.setValueAtTime(0.0001, at);
	gain.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
	gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
	pan.pan.value = -0.3;
	osc.connect(gain).connect(pan).connect(ctx.destination);
	osc.start(at);
	osc.stop(at + 0.2);
}

export function powerUp(ctx: BaseAudioContext, at = ctx.currentTime) {
	const notes = [523.25, 659.25, 783.99, 1046.5];
	const delay = ctx.createDelay(1);
	delay.delayTime.value = 0.12;
	const feedback = ctx.createGain();
	feedback.gain.value = 0.3;
	delay.connect(feedback).connect(delay);
	delay.connect(ctx.destination);
	notes.forEach((frequency, i) => {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		const start = at + i * 0.07;
		osc.frequency.value = frequency;
		gain.gain.setValueAtTime(0.25, start);
		gain.gain.exponentialRampToValueAtTime(0.001, start + 0.15);
		osc.connect(gain);
		gain.connect(ctx.destination);
		gain.connect(delay);
		osc.start(start);
		osc.stop(start + 0.15);
	});
}

export const effects = { coin, laser, explosion, jump, powerUp };
