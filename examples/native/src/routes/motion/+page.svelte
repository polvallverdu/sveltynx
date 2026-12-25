<!-- The transition patterns of Material Design: https://m3.material.io/styles/motion/transitions/transition-patterns -->
<script lang="ts">
	import { BackHandler, Icon, Image, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { startViewTransition } from '@sveltynx/kit/transitions';
	import { trips } from '#lib/trips.ts';

	const tabs = ['Trips', 'Places', 'People'];
	let tab = $state(0);
	let side = $state('slide-left');
	let open = $state<'menu' | 'sheet' | null>(null);
	let snack = $state(false);
	let people = $state<string[]>();

	const show = (what: typeof open) => startViewTransition(() => (open = what));

	function openTab(index: number) {
		startViewTransition(() => {
			side = index > tab ? 'slide-left' : 'slide-right';
			tab = index;
			if (index === 2) people = undefined;
		});
		if (index === 2) setTimeout(() => startViewTransition(() => (people = ['Ada', 'Grace', 'Linus', 'Margaret'])), 1500);
	}

	function save() {
		startViewTransition(() => {
			open = null;
			snack = true;
		});
		setTimeout(() => startViewTransition(() => (snack = false)), 2500);
	}
</script>

{#if open}<BackHandler onback={() => show(null)} />{/if}

<View class="relative flex h-screen flex-col bg-background">
	<View style="height: var(--safe-top)" />
	<View class="flex flex-row items-center justify-between px-4 pt-4">
		<Text class="text-2xl font-bold">Journal</Text>
		<button class="rounded-full p-3" aria-label="More" ontap={() => show('menu')}>
			<Icon path="M12 6v.01M12 12v.01M12 18v.01" class="size-6" />
		</button>
	</View>

	<!-- Lateral -->
	<View class="flex flex-row border-b border-border">
		{#each tabs as name, index (name)}
			<button class="flex flex-1 flex-col items-center py-3" ontap={() => openTab(index)}>
				<Text class={index === tab ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{name}</Text>
				{#if index === tab}
					<View class="absolute bottom-0 h-1 w-12 rounded-full bg-primary" style="view-transition-name: tab-line" />
				{/if}
			</button>
		{/each}
	</View>
	{#key tab}
	<View class="min-h-0 flex-1" style="view-transition-name: tab-{tab}; view-transition-class: {side}">
		{#if tab === 0}
			<ScrollView class="h-full">
				<View class="flex flex-col gap-4 p-4 pb-28">
					<a href="/motion/settings" class="flex flex-row items-center justify-between py-2">
						<Text class="text-base">Settings</Text>
						<Icon path="m9 18 6-6-6-6" class="size-5 text-muted-foreground" />
					</a>
					<!-- Container transform -->
					{#each trips as { id, title, place, photo } (id)}
						<a href="/motion/{id}" class="flex flex-col overflow-hidden rounded-2xl bg-secondary" style="view-transition-name: trip-{id}">
							<Image src={photo} alt="" class="h-40 w-full" />
							<View class="flex flex-col p-4">
								<Text class="text-lg font-semibold">{title}</Text>
								<Text class="text-sm text-muted-foreground">{place}</Text>
							</View>
						</a>
					{/each}
				</View>
			</ScrollView>
		{:else if tab === 1}
			<View class="flex flex-row flex-wrap justify-between gap-y-4 p-4">
				{#each trips as { id, place, photo } (id)}
					<View class="flex w-[48%] flex-col gap-2">
						<Image src={photo} alt="" class="aspect-square w-full rounded-xl" />
						<Text>{place}</Text>
					</View>
				{/each}
			</View>
		{:else}
			<!-- Skeleton loaders -->
			<View class="flex flex-col gap-4 p-4">
				{#each people ?? [0, 1, 2, 3] as person (person)}
					<View class="flex flex-row items-center gap-4">
						<View class="size-12 rounded-full {people ? 'bg-primary' : 'pulse bg-input'}" />
						{#if people}<Text class="text-base">{person}</Text>{:else}<View class="pulse h-4 w-40 rounded-md bg-input" />{/if}
					</View>
				{/each}
			</View>
		{/if}
	</View>
	{/key}

	{#if open}
		<button class="absolute inset-0 bg-black/40" style="view-transition-name: scrim" aria-label="Close" ontap={() => show(null)}></button>
	{/if}

	<!-- Enter and exit -->
	{#if open === 'menu'}
		<View class="absolute right-4 top-24 flex w-52 flex-col rounded-2xl bg-secondary py-2" style="view-transition-name: menu; view-transition-class: expand">
			{#each ['Sort by date', 'Select', 'Export'] as item (item)}
				<button class="px-4 py-3" ontap={() => show(null)}><Text class="text-base">{item}</Text></button>
			{/each}
		</View>
	{/if}
	{#if snack}
		<View class="absolute bottom-10 left-4 right-28 rounded-xl bg-foreground p-4" style="view-transition-name: snack; view-transition-class: from-bottom">
			<Text class="text-background">Entry saved</Text>
		</View>
	{/if}

	<!-- A container within a screen: the button becomes the sheet. -->
	{#if open === 'sheet'}
		<View class="absolute bottom-0 left-0 right-0 flex flex-col gap-5 rounded-3xl bg-secondary p-6 pb-12" style="view-transition-name: new">
			<Text class="text-xl font-bold">New entry</Text>
			<input class="rounded-xl bg-background px-4 py-3" placeholder="Where are you?" />
			<View class="h-28 rounded-xl bg-background" />
			<button class="flex flex-col items-center rounded-full bg-primary py-4" ontap={save}><Text class="font-semibold text-primary-foreground">Save</Text></button>
		</View>
	{:else}
		<button class="absolute bottom-8 right-5 flex size-16 items-center justify-center rounded-2xl bg-primary" style="view-transition-name: new" aria-label="New entry" ontap={() => show('sheet')}>
			<Icon path="M12 5v14M5 12h14" class="size-7 text-primary-foreground" />
		</button>
	{/if}
</View>

<style>
	.pulse {
		animation: pulse 1500ms ease-in-out infinite;
	}
	@keyframes pulse {
		50% {
			opacity: 0.4;
		}
	}
</style>
