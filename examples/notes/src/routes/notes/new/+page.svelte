<script lang="ts">
	import Header from '#lib/components/ui/Header.svelte';
	import NoteForm from '#lib/NoteForm.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<scroll-view scroll-orientation="vertical" class="h-full">
	<Header title="New note" back="/" />
	<NoteForm {form} />
</scroll-view>
