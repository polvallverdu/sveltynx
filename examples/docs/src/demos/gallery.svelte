<script lang="ts">
	import { Button, Checkbox, Icon, Progress, Segments, Switch, Text, View } from '@sveltynx/kit/components';
	import Alert from '#lib/components/ui/Alert.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Glass from '#lib/components/ui/Glass.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import RadioGroup from '#lib/components/ui/RadioGroup.svelte';
	import Separator from '#lib/components/ui/Separator.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import Toggle from '#lib/components/ui/Toggle.svelte';

	const info = ['M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18', 'M12 11v5', 'M12 8h.01'];
	const warning = ['M12 3L2 20h20L12 3', 'M12 10v4', 'M12 17h.01'];
	const plus = ['M12 5v14', 'M5 12h14'];
	const colors = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;
	const speeds = [
		{ value: 'slow', label: 'Slow' },
		{ value: 'normal', label: 'Normal' },
		{ value: 'fast', label: 'Fast' }
	] as const;

	let look = $state<'system' | 'light' | 'dark'>('system');
	let speed = $state<'slow' | 'normal' | 'fast'>('normal');
	let name = $state('Ada');
	let pinned = $state(true);
	let news = $state(false);
	let starred = $state(true);
</script>

<View class="flex flex-col gap-4 bg-background p-4">
	<View class="flex flex-row items-center gap-3">
		<Avatar name="Ada Lovelace" />
		<View class="flex flex-1 flex-col">
			<Text class="text-lg font-semibold text-foreground">Ada Lovelace</Text>
			<Text class="text-sm text-muted-foreground">3 notes waiting</Text>
		</View>
		<Badge>New</Badge>
	</View>

	<View class="flex flex-row gap-2">
		<Button class="flex-1">Save</Button>
		<Button class="flex-1" variant="secondary">Later</Button>
		<Button size="icon" variant="outline" aria-label="New">
			{#snippet icon()}<Icon path={plus} class="text-foreground" />{/snippet}
		</Button>
	</View>

	<Card title="Appearance" description="Light, dark, or what the phone says.">
		<View class="mt-3 flex flex-col gap-3">
			<Segments items={looks} bind:value={look} />
			<Switch label="Keep at the top" bind:checked={pinned} />
			<Checkbox label="Send me news" bind:checked={news} />
		</View>
	</Card>

	<Card title="Account">
		<View class="mt-3 flex flex-col gap-3">
			<Input name="name" label="Name" bind:value={name} />
			<RadioGroup label="Speed" name="speed" items={speeds} bind:value={speed} />
			<Separator />
			<View class="flex flex-row gap-2">
				<Toggle bind:pressed={starred}>Starred</Toggle>
				<Button variant="ghost">Cancel</Button>
				<Button variant="destructive">Delete</Button>
			</View>
		</View>
	</Card>

	<Alert title="Heads up" description="Your notes are saved on this phone.">
		{#snippet icon()}<Icon path={info} class="text-foreground" />{/snippet}
	</Alert>
	<Alert variant="destructive" title="It failed" description="Check your connection and try again.">
		{#snippet icon()}<Icon path={warning} class="text-destructive" />{/snippet}
	</Alert>

	<View class="flex flex-col gap-2">
		<Progress value={60} aria-label="Upload" />
		<View class="flex flex-row items-center gap-3">
			<Skeleton class="h-10 w-10 rounded-full" />
			<View class="flex flex-1 flex-col gap-2">
				<Skeleton class="h-3 w-3/4" />
				<Skeleton class="h-3 w-1/2" />
			</View>
		</View>
	</View>

	<View class="relative h-32 overflow-hidden rounded-xl">
		<View class="flex flex-row">
			{#each colors as color (color)}
				<View class="h-32 flex-1" style="background-color: {color}" />
			{/each}
		</View>
		<Glass class="absolute bottom-3 left-3 right-3 flex flex-row items-center justify-between rounded-2xl border border-border px-4 py-2">
			<Text class="text-base font-medium text-foreground">A floating bar</Text>
			<Button size="sm" variant="glass">Glass</Button>
		</Glass>
	</View>
</View>
