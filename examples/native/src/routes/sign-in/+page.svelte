<!-- The login of an app: the browser gives a code, and the app's own server makes a session of it. -->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as AuthSession from '@sveltynx/auth-session';
	import Button from '#lib/components/ui/Button.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import { ISSUER } from '#lib/login.ts';

	let { data } = $props();
	let request = $state.raw<AuthSession.AuthRequest>();
	let message = $state('');

	/** A new one for each login, and before the tap, as a website may only open a window right after it. */
	const prepare = async () => {
		request = await AuthSession.loadAsync(
			{
				clientId: 'example-server',
				redirectUri: AuthSession.makeRedirectUri({ path: 'sign-in/done' }),
				scopes: ['openid', 'email']
			},
			ISSUER
		);
	};

	async function finish(from: AuthSession.AuthRequest, result: AuthSession.AuthSessionResult) {
		message = 'error' in result && result.error ? result.error.message : result.type;
		console.info(`CHECK NOTE sign-in: ${message}`);
		if (result.type !== 'success') return;
		const answer = await fetch('/api/session/code', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				code: result.params.code,
				codeVerifier: from.codeVerifier,
				redirectUri: from.redirectUri
			})
		});
		if (!answer.ok) message = (await answer.json()).message;
		await invalidateAll();
	}

	async function signIn(options: AuthSession.AuthRequestPromptOptions = {}) {
		if (!request?.url) return;
		const mine = request;
		await finish(mine, await mine.promptAsync({}, options));
		await prepare();
	}

	async function signOut() {
		await fetch('/api/session', { method: 'DELETE' });
		await invalidateAll();
	}

	$effect(() => {
		prepare().catch((error) => (message = `Start it with "bun oauth-server.ts": ${error.message}`));
		// Android may have closed the app while the browser was open.
		AuthSession.getPendingAuthRequestAsync().then((pending) => {
			if (pending) console.info('CHECK NOTE sign-in: from before the app was closed');
			if (pending) finish(pending.request, pending.result);
		});
	});
</script>

<view class="flex h-full flex-col">
	<Header title="sign-in" back="/" />
	<view class="flex flex-col gap-3 p-4">
		{#if data.user}
			<text>Signed in as {data.user.name}</text>
			<Button variant="outline" ontap={signOut}>Sign out</Button>
		{:else}
			<text>Not signed in</text>
			<Button disabled={!request} ontap={() => signIn()}>Sign in</Button>
			<Button variant="outline" disabled={!request} ontap={() => signIn({ preferEphemeralSession: true })}>Sign in in private</Button>
			<Button
				variant="outline"
				disabled={!request}
				ontap={() => {
					signIn();
					setTimeout(AuthSession.dismiss, 5000);
				}}>Sign in within 5 seconds</Button
			>
		{/if}
		<text class="text-muted-foreground">{message}</text>
	</view>
</view>
