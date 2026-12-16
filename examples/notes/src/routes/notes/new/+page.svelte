<script lang="ts">
	import Header from '#lib/components/ui/Header.svelte';
	import NoteForm from '#lib/NoteForm.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<view class="flex h-full flex-col">
	<Header title="New note" back="/" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<NoteForm {form} />
	</scroll-view>
</view>
