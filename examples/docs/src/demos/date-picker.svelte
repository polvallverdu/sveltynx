<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';

	let day = $state<Date | null>(new Date(2026, 11, 24));
	let alarm = $state<Date | null>(null);
</script>

<View class="flex flex-col gap-4 p-4">
	<DatePicker
		name="day"
		label="Day"
		bind:value={day}
		format={(day) => `${day.getDate()}/${day.getMonth() + 1}/${day.getFullYear()}`}
	/>
	<DatePicker mode="time" label="Alarm" placeholder="No alarm" bind:value={alarm} />
</View>
