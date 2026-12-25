<!-- The controls of the package, to see each in every form: the system's, drawn, with the app's own classes, and what scrolls. -->
<script lang="ts">
	import {
		Button, Checkbox, Header, Icon, Progress, ScrollView, Segments, Select, Spinner, Switch, Text, View
	} from '@sveltynx/kit/components';
	import { theme } from 'sveltynx/device';
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
	const variants = ['default', 'secondary', 'destructive', 'outline', 'ghost', 'glass'] as const;
	const sizes = ['sm', 'default', 'lg'] as const;
	const days = ['Day', 'Week', 'Month'].map((label) => ({ value: label.toLowerCase(), label }));
	const plus = 'M12 5v14M5 12h14';
	const native = $derived(params.kind === 'system' ? undefined : false);
	let presses = $state(0);
	let sent = $state(0);
	let on = $state(true);
	let day = $state('week');
	let fruit = $state<string>();
	let top = $state(0);
	let ends = $state('');
</script>

{#snippet title(text: string)}<Text class="pt-2 text-sm text-muted-foreground">{text}</Text>{/snippet}

<View class="flex h-full flex-col bg-background">
	<Header
		title="Controls: {params.kind}"
		back="/"
		{native}
		items={[
			{
				label: 'More',
				icon: plus,
				systemImage: 'ellipsis',
				menu: [
					{ label: 'Press', onPress: () => presses++ },
					{ label: 'Off', disabled: true, onPress: () => presses++ },
					{ label: 'Clear', destructive: true, onPress: () => (presses = 0) }
				]
			}
		]}
	/>
	{#if params.kind === 'scroll'}
		<Text class="px-4 text-foreground">Top {top} {ends}</Text>
		<ScrollView
			class="flex-1"
			onscroll={(event) => (top = Math.round(event.detail.scrollTop))}
			onscrolltoupper={() => (ends = 'upper')}
			onscrolltolower={() => (ends = 'lower')}
		>
			<View class="flex flex-col gap-3 p-4">
				{@render title('Across, without a bar')}
				<ScrollView orientation="horizontal" showsScrollBar={false} class="h-16 w-full">
					<View class="flex flex-row gap-3">
						{#each { length: 12 }, index}<View class="h-16 w-24 shrink-0 bg-secondary"><Text class="p-4 text-foreground">{index}</Text></View>{/each}
					</View>
				</ScrollView>
				{@render title('Does not bounce, shows its bar')}
				<ScrollView bounces={false} showsScrollBar class="h-40 w-full bg-secondary">
					{#each { length: 8 }, index}<Text class="p-3 text-foreground">Still {index}</Text>{/each}
				</ScrollView>
				{@render title('Does not scroll')}
				<ScrollView scrollEnabled={false} class="h-24 w-full bg-secondary">
					{#each { length: 8 }, index}<Text class="p-3 text-foreground">Fixed {index}</Text>{/each}
				</ScrollView>
				{#each { length: 20 }, index}<Text class="py-2 text-foreground">Row {index}</Text>{/each}
			</View>
		</ScrollView>
	{:else}
		<ScrollView class="flex-1">
			<View class="flex flex-col gap-2 p-4">
				<View class="flex flex-row items-center justify-between">
					<Text class="text-foreground">Pressed {presses}, {on ? 'on' : 'off'}, {day}, {fruit ?? 'nothing'}</Text>
					<Button size="sm" variant="outline" {native} ontap={() => (theme.choice = theme.current === 'dark' ? 'light' : 'dark')}>Theme</Button>
				</View>
				{#each variants as variant (variant)}
					<View class="flex flex-row items-center gap-2">
						<Button {variant} {native} ontap={() => presses++}>{variant}</Button>
						<Button {variant} {native} disabled ontap={() => presses++}>Off</Button>
						<Button {variant} {native} size="icon" systemImage="plus" aria-label="Add {variant}" ontap={() => presses++}>
							{#snippet icon()}<Icon path={plus} class="text-muted-foreground" />{/snippet}
						</Button>
					</View>
				{/each}
				<View class="flex flex-row items-center gap-2">
					{#each sizes as size (size)}<Button {size} {native} ontap={() => presses++}>{size}</Button>{/each}
				</View>
				<Button class="w-full" {native} systemImage="star" ontap={() => presses++}>The whole width</Button>
				{@render title(`In a form, sent ${sent} times`)}
				<form
					method="POST"
					class="flex flex-row items-center gap-2"
					use:enhance={({ cancel }) => {
						sent++;
						cancel();
					}}
				>
					<Button type="submit" {native} ontap={() => presses++}>Send</Button>
					<Button type="submit" {native} disabled ontap={() => presses++}>Cannot send</Button>
					<Button {native} ontap={() => presses++}>Only a button</Button>
				</form>
				{@render title('With classes of the app')}
				<View class="flex flex-row items-center gap-2">
					<Button class="rounded-full px-8" {native} ontap={() => presses++}>Round</Button>
					<Button class="h-16 bg-destructive" {native} ontap={() => presses++}>Tall</Button>
				</View>
				<Switch label="Switch" bind:checked={on} {native} />
				<Switch label="Switch in a box" bind:checked={on} {native} class="rounded-xl bg-secondary px-4" />
				<Switch label="Off" checked disabled {native} />
				<Checkbox label="Checkbox" bind:checked={on} {native} />
				<Checkbox label="Off" checked disabled {native} />
				<Progress value={40} {native} />
				<Progress value={40} {native} class="mx-8 w-auto" />
				<View class="flex flex-row items-center gap-4">
					<Spinner size="sm" {native} /><Spinner {native} /><Spinner size="lg" {native} />
				</View>
				<Segments items={days} bind:value={day} {native} />
				<Segments items={days} bind:value={day} {native} class="rounded-full bg-input" />
				<Select items={days} bind:value={fruit} label="Select" {native} />
				<Select items={days} value="day" label="Off" disabled {native} />
			</View>
		</ScrollView>
	{/if}
</View>
