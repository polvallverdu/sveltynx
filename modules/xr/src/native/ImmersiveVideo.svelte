<script>
	import { untrack } from 'svelte';
	import { listenForClose, sessions } from '../native.js';
	import { projectionOf, stereoOf } from '../session.js';

	let { player, projection = 'flat', stereo = 'mono', open = $bindable(false), onclose, onerror } = $props();

	let session = $state.raw();

	$effect(() => {
		if (!open || !player) return;
		listenForClose();
		const opened = sessions.open(
			{ video: player },
			untrack(() => projectionOf(projection)),
			untrack(() => stereoOf(stereo)),
			{
				closed: () => {
					open = false;
					onclose?.();
				},
				failed: (message) => {
					open = false;
					onerror?.({ message });
				}
			}
		);
		session = opened;
		return () => {
			session = undefined;
			opened.close();
		};
	});

	$effect(() => {
		const p = projectionOf(projection);
		const s = stereoOf(stereo);
		untrack(() => session)?.update(p, s);
	});
</script>
