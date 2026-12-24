<!-- The labels of a note, and all that there are: choose, make, rename and delete them. -->
<script lang="ts">
	import { confirm } from '@sveltynx/dialogs';
	import { Button, Checkbox, Icon, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { reasonOf } from '#lib/app.svelte.ts';
	import * as icons from '#lib/icons.ts';
	import { COLORS, type Label } from '#lib/note.ts';
	import { addLabel, changeLabel, getLabels, removeLabel } from '#lib/notes.remote.ts';
	import Marked from './Marked.svelte';
	import Sheet from './ui/Sheet.svelte';

	interface Props {
		open: boolean;
		chosen: readonly string[];
		onchange: (labels: string[]) => void;
	}
	let { open = $bindable(), chosen, onchange }: Props = $props();

	const answer = $derived(getLabels());
	const labels = $derived(answer.current ?? []);

	let name = $state('');
	let color = $state(0);
	let editing = $state<string>();
	let problem = $state('');

	const toggle = (id: string) =>
		onchange(chosen.includes(id) ? chosen.filter((it) => it !== id) : [...chosen, id]);

	/** Shows the change at once, and takes it back if the server says no. */
	async function apply(run: PromiseLike<unknown>): Promise<boolean> {
		problem = '';
		try {
			await run;
			return true;
		} catch (error) {
			const { status, message } = reasonOf(error);
			problem = status ? message : 'Labels need a connection';
			return false;
		}
	}

	const sorted = (list: Label[]) => list.sort((a, b) => a.name.localeCompare(b.name));

	async function save() {
		const wanted = { id: editing ?? crypto.randomUUID(), name: name.trim(), color };
		if (!wanted.name) return;
		const isNew = !editing;
		const others = (list: Label[]) => list.filter((it) => it.id !== wanted.id);
		const change = (isNew ? addLabel : changeLabel)(wanted).updates(
			answer.withOverride((list) => sorted([...others(list), wanted]))
		);
		if (!(await apply(change))) return;
		if (isNew) onchange([...chosen, wanted.id]);
		stop();
	}

	async function remove() {
		const id = editing;
		if (!id) return;
		const isSure = await confirm('Delete the label?', 'The notes with it stay.', { ok: 'Delete', destructive: true });
		if (!isSure) return;
		const change = removeLabel(id).updates(answer.withOverride((list) => list.filter((it) => it.id !== id)));
		if (await apply(change)) {
			onchange(chosen.filter((it) => it !== id));
			stop();
		}
	}

	function edit(label: Label) {
		editing = label.id;
		({ name, color } = label);
		problem = '';
	}
	function stop() {
		editing = undefined;
		name = problem = '';
		color = (labels.length + 1) % COLORS.length;
	}
</script>

<Sheet bind:open title="Labels">
	{#snippet children(close)}
		<ScrollView class="labels">
			{#each labels as label (label.id)}
				<View class="flex h-12 flex-row items-center gap-3">
					<Checkbox checked={chosen.includes(label.id)} onchange={() => toggle(label.id)} />
					<button type="button" class="flex min-w-0 flex-1 flex-row items-center" ontap={() => toggle(label.id)}>
						<Marked text={label.name} color={label.color} large />
					</button>
					<button type="button" aria-label="Change {label.name}" class="flex h-12 w-12 items-center justify-center" ontap={() => edit(label)}>
						<Icon path={icons.pen} size={18} class="text-muted-foreground" />
					</button>
				</View>
			{:else}
				<Text class="py-2 text-base text-muted-foreground">
					A label is a stroke with a highlighter. A note can have several.
				</Text>
			{/each}
		</ScrollView>
		<View class="mt-2 flex flex-col gap-3 border-t border-border pt-3">
			<View class="flex flex-row items-center gap-2">
				<View class="flex h-12 flex-1 flex-row items-center border-b border-input">
					<input
						bind:value={name}
						maxlength={30}
						placeholder="A new label"
						aria-label="Name of the label"
						class="h-12 min-w-0 flex-1 bg-transparent text-[17px] text-foreground"
						onconfirm={save}
					/>
				</View>
				<Button disabled={!name.trim()} ontap={save}>{editing ? 'Save' : 'Add'}</Button>
			</View>
			<View class="flex flex-row flex-wrap gap-1" role="radiogroup" aria-label="Color">
				{#each COLORS as title, index (title)}
					<button
						type="button"
						role="radio"
						aria-checked={color === index}
						aria-label={title}
						class="flex h-11 w-11 items-center justify-center rounded-md border-2 {color === index ? 'border-foreground' : 'border-transparent'}"
						ontap={() => (color = index)}
					>
						<View class="h-6 w-7 rounded-sm" style="background-color: var(--marker-{index})" />
					</button>
				{/each}
			</View>
			{#if problem}<Text class="text-base text-destructive" role="alert">{problem}</Text>{/if}
			<View class="flex flex-row justify-between">
				{#if editing}
					<View class="flex flex-row gap-1">
						<Button variant="ghost" ontap={stop}>Cancel</Button>
						<Button variant="destructive" ontap={remove}>Delete</Button>
					</View>
				{:else}
					<View></View>
				{/if}
				<Button variant="secondary" ontap={close}>Done</Button>
			</View>
		</View>
	{/snippet}
</Sheet>

<style>
	.labels {
		max-height: 260px;
	}
</style>
