<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import Button from './components/ui/Button.svelte';
	import Input from './components/ui/Input.svelte';
	import Switch from './components/ui/Switch.svelte';
	import Textarea from './components/ui/Textarea.svelte';
	import { toast } from './components/ui/Toaster.svelte';

	interface Props {
		/** The note to change. Without it the form makes a new one. */
		note?: { title: string; body: string; pinned: boolean };
		form: { errors?: { title?: string; body?: string } } | null;
	}

	let { note, form }: Props = $props();

	// svelte-ignore state_referenced_locally
	let title = $state(note?.title ?? '');
	// svelte-ignore state_referenced_locally
	let body = $state(note?.body ?? '');
	// svelte-ignore state_referenced_locally
	let pinned = $state(note?.pinned ?? false);
	let saving = $state(false);

	const save: SubmitFunction = () => {
		saving = true;
		return async ({ result, update }) => {
			await update({ reset: false });
			saving = false;
			if (result.type === 'redirect') toast('Saved');
			if (result.type === 'error') toast(result.error.message, { variant: 'destructive' });
		};
	};
</script>

<form method="POST" action="?/save" use:enhance={save} class="flex flex-col gap-4 p-4">
	<Input name="title" label="Title" bind:value={title} error={form?.errors?.title} />
	<Textarea name="body" label="Note" bind:value={body} error={form?.errors?.body} />
	<Switch name="pinned" label="Keep at the top" bind:checked={pinned} />
	<Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
</form>
