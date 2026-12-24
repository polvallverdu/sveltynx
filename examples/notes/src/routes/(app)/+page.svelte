<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import NoteList from '#lib/components/NoteList.svelte';
</script>

{#if device.platform === 'web' || device.window.width >= 768}
	<!-- The list is next to this. -->
	<View class="flex h-full flex-row">
		<View class="w-16 shrink-0 border-r border-margin"></View>
		<View class="flex-1 px-6 pt-20">
			<Text class="text-lg text-muted-foreground">Choose a note, or start a new one.</Text>
		</View>
	</View>
{:else}
	<NoteList />
{/if}
