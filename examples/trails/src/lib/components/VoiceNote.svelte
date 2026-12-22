<script lang="ts">
	import { useAudioPlayer } from '@sveltynx/audio';
	import { Icon } from '@sveltynx/kit/components';
	import { addressOf } from '#lib/files.ts';
	import { clock } from '#lib/format.ts';
	import type { VoiceNote } from '#lib/hike.ts';
	import { pause, play } from '#lib/icons.ts';

	let { note }: { note: VoiceNote } = $props();

	// svelte-ignore state_referenced_locally
	const player = useAudioPlayer(addressOf(note.name));
	const part = $derived(Math.min(1, player.currentTime / Math.max(note.seconds, 0.1)));

	async function toggle() {
		if (player.playing) return player.pause();
		if (part > 0.98) await player.seekTo(0);
		player.play();
	}
</script>

<button class="flex h-14 flex-row items-center gap-4 active:opacity-80" aria-label={player.playing ? 'Pause' : 'Play the voice note'} ontap={toggle}>
	<view class="flex h-12 w-12 items-center justify-center rounded-full bg-primary">
		<Icon path={player.playing ? pause : play} class="text-primary-foreground" />
	</view>
	<view class="h-1 flex-1 bg-ridge">
		<view class="h-1 bg-foreground" style="width: {part * 100}%"></view>
	</view>
	<text class="font-sign text-xl text-foreground">{clock(player.playing ? player.currentTime : note.seconds).slice(2)}</text>
</button>
