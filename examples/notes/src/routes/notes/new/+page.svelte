<script lang="ts">
	import { Header, ScrollView, View } from '@sveltynx/kit/components';
	import NoteForm from '#lib/NoteForm.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<View class="flex h-full flex-col">
	<Header title="New note" back="/" />
	<ScrollView class="flex-1">
		<NoteForm {form} />
	</ScrollView>
</View>
