<script lang="ts">
	import { Icon } from '@sveltynx/kit/components';
	import Alert from '#lib/components/ui/Alert.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Glass from '#lib/components/ui/Glass.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import Progress from '#lib/components/ui/Progress.svelte';
	import RadioGroup from '#lib/components/ui/RadioGroup.svelte';
	import Segments from '#lib/components/ui/Segments.svelte';
	import Separator from '#lib/components/ui/Separator.svelte';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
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

<view class="flex flex-col gap-4 bg-background p-4">
	<view class="flex flex-row items-center gap-3">
		<Avatar name="Ada Lovelace" />
		<view class="flex flex-1 flex-col">
			<text class="text-lg font-semibold text-foreground">Ada Lovelace</text>
			<text class="text-sm text-muted-foreground">3 notes waiting</text>
		</view>
		<Badge>New</Badge>
	</view>

	<view class="flex flex-row gap-2">
		<Button class="flex-1">Save</Button>
		<Button class="flex-1" variant="secondary">Later</Button>
		<Button size="icon" variant="outline" aria-label="New">
			{#snippet icon()}<Icon path={plus} class="text-foreground" />{/snippet}
		</Button>
	</view>

	<Card title="Appearance" description="Light, dark, or what the phone says.">
		<view class="mt-3 flex flex-col gap-3">
			<Segments items={looks} bind:value={look} />
			<Switch label="Keep at the top" bind:checked={pinned} />
			<Checkbox label="Send me news" bind:checked={news} />
		</view>
	</Card>

	<Card title="Account">
		<view class="mt-3 flex flex-col gap-3">
			<Input name="name" label="Name" bind:value={name} />
			<RadioGroup label="Speed" name="speed" items={speeds} bind:value={speed} />
			<Separator />
			<view class="flex flex-row gap-2">
				<Toggle bind:pressed={starred}>Starred</Toggle>
				<Button variant="ghost">Cancel</Button>
				<Button variant="destructive">Delete</Button>
			</view>
		</view>
	</Card>

	<Alert title="Heads up" description="Your notes are saved on this phone.">
		{#snippet icon()}<Icon path={info} class="text-foreground" />{/snippet}
	</Alert>
	<Alert variant="destructive" title="It failed" description="Check your connection and try again.">
		{#snippet icon()}<Icon path={warning} class="text-destructive" />{/snippet}
	</Alert>

	<view class="flex flex-col gap-2">
		<Progress value={60} aria-label="Upload" />
		<view class="flex flex-row items-center gap-3">
			<Skeleton class="h-10 w-10 rounded-full" />
			<view class="flex flex-1 flex-col gap-2">
				<Skeleton class="h-3 w-3/4" />
				<Skeleton class="h-3 w-1/2" />
			</view>
		</view>
	</view>

	<view class="relative h-32 overflow-hidden rounded-xl">
		<view class="flex flex-row">
			{#each colors as color (color)}
				<view class="h-32 flex-1" style="background-color: {color}"></view>
			{/each}
		</view>
		<Glass class="absolute bottom-3 left-3 right-3 flex flex-row items-center justify-between rounded-2xl border border-border px-4 py-2">
			<text class="text-base font-medium text-foreground">A floating bar</text>
			<Button size="sm" variant="glass">Glass</Button>
		</Glass>
	</view>
</view>
