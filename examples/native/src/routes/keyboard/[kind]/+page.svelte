<!-- Fields where the keyboard matters: over a list, down a form, by the system's choices, in a sheet, at the end of a chat. -->
<script lang="ts">
	import { Button, Header, List, ScrollView, Segments, Select, Text, View } from '@sveltynx/kit/components';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
	const colors = ['#e4572e', '#17bebb', '#ffc914', '#2e282a', '#76b041'];
	const rows = Array.from({ length: 60 }, (_, index) => ({ id: index + 1, color: colors[index % 5] }));
	let query = $state('');
	let story = $state('');
	let message = $state('');
	let sent = $state<string[]>([]);
	const days = ['Day', 'Week', 'Month'].map((label) => ({ value: label.toLowerCase(), label }));
	const fruits = ['Apple', 'Pear', 'Cherry'].map((label) => ({ value: label.toLowerCase(), label }));
	let day = $state('week');
	let fruit = $state<string>();
	let name = $state('');
	let open = $state(false);
	const found = $derived(rows.filter(({ id }) => `Row ${id}`.includes(query)));
	const field = 'h-12 rounded-lg border border-input px-3 text-foreground';
</script>

{#snippet line(row: (typeof rows)[number])}
	<View class="h-14 flex flex-row items-center gap-3 px-4">
		<View class="h-10 w-10 rounded-full" style="background-color: {row.color}" />
		<Text class="text-foreground">Row {row.id}</Text>
	</View>
{/snippet}

<View class="flex h-full flex-col bg-background">
	<Header title="Keyboard: {params.kind}" back="/" />
	{#if params.kind === 'search'}
		<View class="p-4"><input class={field} placeholder="Search" bind:value={query} /></View>
		<List items={found} estimatedHeight={56} class="flex-1">
			{#snippet row(item)}{@render line(item)}{/snippet}
		</List>
	{:else if params.kind === 'form'}
		<ScrollView class="flex-1">
			<View class="flex flex-col gap-4 p-4">
				{#each rows.slice(0, 12) as { id } (id)}
					<Text class="text-foreground">Field {id}</Text>
					<input class={field} placeholder="Field {id}" />
				{/each}
				<Text class="text-foreground">Story</Text>
				<textarea class="h-40 rounded-lg border border-input p-3 text-foreground" placeholder="Story" bind:value={story}></textarea>
				<Text class="text-foreground">The end of the form</Text>
			</View>
		</ScrollView>
	{:else if params.kind === 'choices'}
		<ScrollView class="flex-1">
			<View class="flex flex-col gap-4 p-4">
				<Text class="text-foreground">Chosen: {day}, {fruit ?? 'nothing'}, {name || 'no name'}</Text>
				<input class={field} placeholder="First" />
				<Segments items={days} bind:value={day} />
				<Select items={fruits} bind:value={fruit} label="Fruit" />
				<Select items={fruits} value="pear" label="Cannot change" disabled />
				<input class={field} placeholder="Last" />
				<Button variant="secondary" ontap={() => (open = true)}>Open the sheet</Button>
			</View>
		</ScrollView>
		<Sheet bind:open title="Name it">
			{#snippet children(close)}
				<View class="flex flex-col gap-4">
					<input class={field} placeholder="Name" bind:value={name} />
					<Select items={fruits} bind:value={fruit} label="Fruit in the sheet" />
					<Button ontap={close}>Save</Button>
				</View>
			{/snippet}
		</Sheet>
	{:else}
		<ScrollView class="flex-1">
			{#each rows.slice(0, 20) as row (row.id)}{@render line(row)}{/each}
			{#each sent as text, index (index)}<Text class="p-4 text-foreground">{text}</Text>{/each}
		</ScrollView>
		<View class="flex flex-row gap-3 border-t border-input bg-secondary p-3" style="padding-bottom: calc(12px + var(--safe-bottom))">
			<input class="flex-1 {field} bg-background" placeholder="Message" bind:value={message} />
			<button class="h-12 justify-center rounded-lg bg-primary px-4" ontap={() => { sent.push(message); message = ''; }}>
				<Text class="text-primary-foreground">Send</Text>
			</button>
		</View>
	{/if}
</View>
