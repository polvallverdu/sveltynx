<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, Header, ScrollView, Text, View } from '@sveltynx/kit/components';
	import Input from '#lib/components/ui/Input.svelte';
	import { addNote, listNotes, type Note, removeNote } from '#lib/notes.ts';

	let notes = $state.raw<Note[]>();
	let text = $state('');
	let problem = $state('');

	/** Does something with the database, and shows the notes that it has then. */
	async function change(body?: () => Promise<void>) {
		problem = '';
		try {
			await body?.();
			notes = await listNotes();
		} catch (error) {
			problem = String(error);
		}
	}

	function add() {
		const note = text.trim();
		if (!note) return;
		text = '';
		change(() => addNote(note));
	}

	onMount(() => {
		change();
	});
</script>

<View class="screen">
	<Header title="Notes" back="/" />
	<ScrollView class="fill">
		<View class="content">
			<Input label="New note" bind:value={text} onconfirm={add} />
			<Button ontap={add} disabled={!text.trim()}>Add</Button>
			{#if problem}<Text class="text problem">{problem}</Text>{/if}
			{#each notes as note (note.id)}
				<View class="note">
					<Text class="text fill">{note.text}</Text>
					<Button variant="ghost" ontap={() => change(() => removeNote(note.id))}>Delete</Button>
				</View>
			{:else}
				{#if notes}
					<Text class="text quiet">
						Notes stay on this phone. They need no server and no connection.
					</Text>
				{/if}
			{/each}
		</View>
	</ScrollView>
</View>

<style>
	.note {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: 16px;
		border-bottom: 1px solid var(--border);
	}
	.problem {
		color: var(--destructive);
	}
</style>
