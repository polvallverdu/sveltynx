<script lang="ts">
	import { type AudioPlayer, useAudioPlayer } from '@sveltynx/audio';

	let { source, made }: { source: string; made: (player: AudioPlayer) => void } = $props();
	// svelte-ignore state_referenced_locally
	made(useAudioPlayer(source));
</script>
