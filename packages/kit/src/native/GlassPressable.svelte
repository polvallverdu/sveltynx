<script>
	import Blur from './Blur.svelte';
	import { fingerIn, glass, motion } from './controls.svelte.js';

	// A piece of glass that grows and lights up under the finger, and springs back when let go.
	let { children, onPress, label, disabled = false, prominent = false, chosen = false, grow = 1.08, blur = 5, lens = 16, style = '', class: className = '', role = 'button' } = $props();
	let pressed = $state(false);
	/** Where the finger is, which is where the glass lights up. */
	let touch = $state('');
	const look = $derived(glass());
	const fill = $derived(prominent ? (pressed ? look.prominentLit : look.prominent) : pressed ? look.lit : look.tint);
	// Quick to answer the finger, slow and springy to settle.
	const move = $derived(pressed ? `transform 0.16s ${motion.out}` : `transform 0.55s ${motion.spring}`);

	function leave() {
		pressed = false;
		touch = '';
	}
</script>

<Blur
	radius={blur}
	{lens}
	{touch}
	fallback={look.fallback}
	class={className}
	{role}
	aria-label={label}
	aria-selected={role === 'tab' ? chosen : undefined}
	style="display: flex; flex-direction: row; align-items: center; justify-content: center; background-color: {fill}; box-shadow: {look.shadow}; transform: scale({pressed ? grow : 1}); transition: {move}, background-color 0.25s ease-out; {disabled ? 'opacity: 0.45;' : ''} {style}"
	ontouchstart={(event) => {
		pressed = !disabled;
		if (pressed) touch = fingerIn(event);
	}}
	ontouchmove={(event) => pressed && (touch = fingerIn(event))}
	ontouchend={leave}
	ontouchcancel={leave}
	ontap={(event) => !disabled && onPress?.(event)}
>
	{@render children?.()}
</Blur>
