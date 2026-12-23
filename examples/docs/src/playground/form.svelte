<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Stepper from '#lib/components/ui/Stepper.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import Toaster, { toast } from '#lib/components/ui/Toaster.svelte';

	const rooms = [
		{ value: 'inside', label: 'Inside' },
		{ value: 'terrace', label: 'On the terrace' }
	];

	let name = $state('');
	let email = $state('');
	let day = $state<Date | null>(null);
	let guests = $state(2);
	let room = $state('inside');
	let reminder = $state(true);
	let tried = $state(false);

	const errors = $derived({
		name: name.trim() ? '' : 'Write your name',
		email: email.includes('@') ? '' : 'Write an email address',
		day: day ? '' : 'Choose a day'
	});

	// In an app this can be a <form method="POST"> with an action on your server.
	function book() {
		tried = true;
		if (errors.name || errors.email || errors.day) return;
		toast(`A table for ${guests}, ${name.trim()}`);
		tried = false;
	}
</script>

<view class="flex h-full flex-col">
	<Header title="Book a table" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<view class="flex flex-col gap-4 p-4">
			<Input label="Name" bind:value={name} error={tried ? errors.name : ''} />
			<Input
				label="Email"
				type="email"
				autocapitalize="none"
				bind:value={email}
				error={tried ? errors.email : ''}
			/>
			<DatePicker label="Day" bind:value={day} />
			{#if tried && errors.day}<text class="text-sm text-destructive">{errors.day}</text>{/if}
			<Stepper label="Guests" bind:value={guests} min={1} max={12} />
			<Select label="Where" items={rooms} bind:value={room} />
			<Switch label="Remind me the day before" bind:checked={reminder} />
			<Button ontap={book}>Book</Button>
		</view>
	</scroll-view>
</view>
<Toaster />
