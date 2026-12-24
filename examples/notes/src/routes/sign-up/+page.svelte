<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import { page } from '$app/state';
	import SignForm from '#lib/components/SignForm.svelte';
</script>

<SignForm kind="up">
	{#if page.data.user?.isGuest}
		<Text class="text-[17px] leading-normal text-foreground">
			Everything that you wrote as a guest comes along.
		</Text>
	{/if}
</SignForm>
