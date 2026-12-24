<!--
The note for a browser without JavaScript, or before it is there: the whole text in one field, and a
button for each line to tick. The phone never needs it.
-->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import type { Note } from '#lib/note.ts';
	import { writePlain } from '#lib/notes.remote.ts';
	import { parse } from '#lib/text.ts';

	let { note }: { note: Note } = $props();

	const form = $derived(writePlain.for(note.id));
	const { fields } = $derived(form);
	const blocks = $derived(parse(note.body));
</script>

{#if device.platform === 'web'}
	<noscript>
		<form {...form} class="flex flex-col gap-3 p-4 md:p-8">
			<input {...fields.id.as('hidden', note.id)} />
			<input {...fields.base.as('hidden', String(note.version))} />
			<input {...fields.title.as('text', note.title)} aria-label="Title" placeholder="Title" class="font-strong text-[28px]" />
			{#each blocks as block, index (index)}
				{#if block.kind === 'check'}
					<View class="flex flex-row items-center gap-3">
						<button {...fields.tick.as('submit', String(index))} class="h-11 justify-center rounded-sm border border-input px-3">
							<Text>{block.done ? 'Undo' : 'Tick'}</Text>
						</button>
						<Text class="text-[17px] {block.done ? 'line-through' : ''}">{block.text}</Text>
					</View>
				{/if}
			{/each}
			<!-- Not with `as('text')`: the server would leave a text out that comes in a spread. -->
			<textarea
				name={fields.body.as('text').name}
				value={note.body}
				rows="14"
				aria-label="Text"
				placeholder="Start writing. A line that starts with - [ ] is something to do."
				class="border border-input p-3 text-[17px] leading-relaxed"
			></textarea>
			{#each fields.allIssues() ?? [] as issue (issue.message)}<Text class="text-destructive" role="alert">{issue.message}</Text>{/each}
			<View class="flex flex-row gap-3">
				<button type="submit" class="h-12 justify-center rounded-md bg-primary px-5"><Text class="text-primary-foreground">Save</Text></button>
				<button {...fields.remove.as('submit', 'yes')} class="h-12 justify-center rounded-md border border-input px-5"><Text>Delete</Text></button>
			</View>
		</form>
		<style>
			.needs-script { display: none; }
		</style>
	</noscript>
{/if}
