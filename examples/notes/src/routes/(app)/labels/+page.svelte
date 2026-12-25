<script lang="ts">
	import { confirm } from '@sveltynx/dialogs';
	import { Button, Header, ScrollView, Select, Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import { reasonOf } from '#lib/app.svelte.ts';
	import Marked from '#lib/components/Marked.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import { COLORS, type Label } from '#lib/note.ts';
	import { addLabel, changeLabel, getLabels, removeLabel } from '#lib/notes.remote.ts';

	const answer = getLabels();
	const labels = $derived(answer.current ?? []);
	const colors = COLORS.map((label, index) => ({ value: String(index), label }));

	let name = $state('');
	let color = $state('0');
	/** The one that is being changed, and otherwise the form makes a new one. */
	let editing = $state<string>();
	let problem = $state('');

	/** Shows the change at once, and takes it back if the server says no. */
	async function apply(run: PromiseLike<unknown>) {
		problem = '';
		try {
			await run;
			stop();
		} catch (error) {
			const { status, message } = reasonOf(error);
			problem = status ? message : 'Labels need a connection';
		}
	}

	const sorted = (list: Label[]) => list.sort((a, b) => a.name.localeCompare(b.name));
	const without = (list: Label[], id: string) => list.filter((it) => it.id !== id);

	function save() {
		const wanted = { id: editing ?? crypto.randomUUID(), name: name.trim(), color: Number(color) };
		if (!wanted.name) return;
		const change = editing ? changeLabel : addLabel;
		void apply(change(wanted).updates(answer.withOverride((list) => sorted([...without(list, wanted.id), wanted]))));
	}

	async function remove(id: string) {
		const isSure = await confirm('Delete the label?', 'The notes with it stay.', { ok: 'Delete', destructive: true });
		if (isSure) await apply(removeLabel(id).updates(answer.withOverride((list) => without(list, id))));
	}

	function edit(label: Label) {
		editing = label.id;
		name = label.name;
		color = String(label.color);
		problem = '';
	}
	function stop() {
		editing = undefined;
		name = problem = '';
		color = String((Number(color) + 1) % COLORS.length);
	}
</script>

<View class="flex h-full min-h-0 flex-col">
	<Header title="Labels" back="/" native={device.platform === 'ios' && device.window.width >= 768 ? false : undefined} class="sticky top-0 z-10 bg-background px-2" />
	<ScrollView class="min-h-0 flex-1">
		<View class="flex min-h-full flex-row">
			<View class="w-14 shrink-0 border-r border-margin md:w-16"></View>
			<View class="flex min-w-0 max-w-xl flex-1 flex-col gap-4 px-4 pb-8 pt-4">
				{#each labels as label (label.id)}
					<View class="flex min-h-12 flex-row items-center gap-2">
						<View class="flex min-w-0 flex-1 flex-row"><Marked text={label.name} color={label.color} large /></View>
						<Button variant="secondary" size="sm" aria-label="Change {label.name}" ontap={() => edit(label)}>Change</Button>
						<Button variant="ghost" size="sm" aria-label="Delete {label.name}" ontap={() => remove(label.id)}>Delete</Button>
					</View>
				{:else}
					<Text class="text-[17px] leading-normal text-muted-foreground">
						A label is a stroke with a highlighter. A note can have several, and the list shows the notes of one.
					</Text>
				{/each}
				<View class="mt-2 flex flex-col gap-4 border-t border-border pt-5">
					<Input
						bind:value={name}
						label={editing ? 'New name' : 'A new label'}
						maxlength={30}
						error={problem}
						onconfirm={save}
					/>
					<View class="flex flex-row items-end gap-3">
						<View class="min-w-0 flex-1"><Select label="Highlighter" items={colors} bind:value={color} /></View>
						<View class="flex h-12 flex-row items-center"><Marked text={name.trim() || 'Like this'} color={Number(color)} large /></View>
					</View>
					<View class="flex flex-row gap-2">
						<Button disabled={!name.trim()} ontap={save}>{editing ? 'Save' : 'Add'}</Button>
						{#if editing}<Button variant="ghost" ontap={stop}>Cancel</Button>{/if}
					</View>
				</View>
			</View>
		</View>
	</ScrollView>
</View>
