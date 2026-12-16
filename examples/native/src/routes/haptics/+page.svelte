<script lang="ts">
	import * as Haptics from '@sveltynx/haptics';
	import Button from '#lib/components/ui/Button.svelte';
	import Checks from '#lib/Checks.svelte';

	const { ImpactFeedbackStyle: Impact, NotificationFeedbackType: Notice, AndroidHaptics } = Haptics;
	const checks = {
		'every impact': async () => {
			for (const style of Object.values(Impact)) await Haptics.impactAsync(style);
		},
		'every notice': async () => {
			for (const type of Object.values(Notice)) await Haptics.notificationAsync(type);
		},
		selection: () => Haptics.selectionAsync(),
		'every touch of Android': async () => {
			for (const type of Object.values(AndroidHaptics)) await Haptics.performAndroidHapticsAsync(type);
		}
	};
</script>

<Checks title="haptics" {checks}>
	{#each Object.values(Impact) as style (style)}
		<Button variant="outline" ontap={() => Haptics.impactAsync(style)}>{style}</Button>
	{/each}
	{#each Object.values(Notice) as type (type)}
		<Button variant="outline" ontap={() => Haptics.notificationAsync(type)}>{type}</Button>
	{/each}
</Checks>
