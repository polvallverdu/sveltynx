<!-- Only there when the server has the two settings for it. -->
<script lang="ts">
	import { Button, Text } from '@sveltynx/kit/components';
	import { openAuthSessionAsync } from '@sveltynx/web-browser';
	import { device } from 'sveltynx/device';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { startGitHub } from '#lib/account.remote.ts';
	import { reasonOf } from '#lib/app.svelte.ts';

	const CALLBACK = '/api/auth/callback/github';
	let problem = $state('');

	async function start() {
		problem = '';
		try {
			const url = await startGitHub();
			if (!url) return;
			if (device.platform === 'web') {
				location.href = url;
				return;
			}
			// The login ends in the phone's browser, and the server hands it to the app: see `hooks.server.ts`.
			// The app asks for the last step itself, so it gets the cookie.
			const result = await openAuthSessionAsync(url, `sveltynx-notes:/${CALLBACK}`);
			if (result.type !== 'success') return;
			await fetch(CALLBACK + new URL(result.url).search);
			await invalidateAll();
		} catch (error) {
			problem = reasonOf(error).message;
		}
	}
</script>

{#if page.data.hasGitHub}
	<Button variant="outline" class="w-full" ontap={start}>Go on with GitHub</Button>
	{#if problem}<Text class="text-base text-destructive" role="alert">{problem}</Text>{/if}
{/if}
