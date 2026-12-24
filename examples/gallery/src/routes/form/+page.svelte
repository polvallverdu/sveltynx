<script lang="ts">
	import { enhance } from '$app/forms';
	import { Button, Header, ScrollView, Switch, View } from '@sveltynx/kit/components';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import Textarea from '#lib/components/ui/Textarea.svelte';
	import { toast } from '#lib/components/ui/Toaster.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	let name = $state('');
	let about = $state('');
	let news = $state(false);
	let asking = $state(false);
</script>

<View class="flex h-full flex-col">
	<Header title="A form" />
	<ScrollView class="flex-1">
		<form
			method="POST"
			action="?/save"
			class="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 md:p-8"
			use:enhance={() =>
				async ({ result, update }) => {
					await update({ reset: false });
					if (result.type === 'redirect') toast('Saved');
				}}
		>
			<Input name="name" label="Name" bind:value={name} error={form?.errors?.name} />
			<Textarea name="about" label="About you" bind:value={about} error={form?.errors?.about} />
			<Switch name="news" label="Send me news" bind:checked={news} />
			<Button type="submit">Save</Button>
			<Button type="button" variant="outline" ontap={() => (asking = true)}>Clear</Button>
		</form>
	</ScrollView>
</View>

<Dialog bind:open={asking} title="Clear the form?" description="What you wrote is lost.">
	{#snippet actions(close)}
		<Button variant="outline" ontap={close}>Keep it</Button>
		<Button
			variant="destructive"
			ontap={() => {
				name = about = '';
				news = false;
				close();
			}}>Clear it</Button
		>
	{/snippet}
</Dialog>
