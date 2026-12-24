<!-- Signs in by itself. Start the login server first: "bun oauth-server.ts". -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import * as AuthSession from '@sveltynx/auth-session';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';
	import { ISSUER } from '#lib/login.ts';

	const isPhone = device.platform !== 'web';

	async function login(hint: 'ana' | 'nobody', more: Partial<AuthSession.AuthRequestConfig> = {}) {
		const discovery = await AuthSession.fetchDiscoveryAsync(ISSUER);
		const request = await AuthSession.loadAsync(
			{
				clientId: 'example-app',
				redirectUri: AuthSession.makeRedirectUri({ path: 'sign-in/done' }),
				scopes: ['openid', 'email'],
				...more,
				extraParams: { login_hint: hint, ...more.extraParams }
			},
			discovery
		);
		const result = await request.promptAsync(discovery);
		const params = 'params' in result ? result.params : {};
		const { redirectUri, codeVerifier } = request;
		const code = { clientId: 'example-app', code: params.code ?? '', redirectUri, codeVerifier };
		return { result, params, code, discovery };
	}
	const send = (path: string, method: string, body?: object) =>
		fetch(path, {
			method,
			headers: { 'content-type': 'application/json' },
			body: body && JSON.stringify(body)
		});
	const user = async () => (await fetch('/api/session')).json();

	const checks = {
		'makes the address to come back to': () => {
			if (isPhone) equal(AuthSession.makeRedirectUri({ path: '/auth', queryParams: { a: 'b' } }), 'sveltynx-modules://auth?a=b');
			else equal(AuthSession.makeRedirectUri({ path: '/auth' }), `${location.origin}/auth`);
		},
		'keeps secrets out of the app': async () => {
			const config = { clientId: 'a', redirectUri: 'b', code: 'c', clientSecret: 'd' };
			await fails(() => AuthSession.exchangeCodeAsync(config, { tokenEndpoint: ISSUER }), /server/);
		},
		'signs in, refreshes and signs out': async () => {
			const { result, code, discovery } = await login('ana');
			equal(result.type, 'success');
			const { clientId } = code;
			const tokens = await AuthSession.exchangeCodeAsync(code, discovery);
			equal((await AuthSession.fetchUserInfoAsync(tokens, discovery)).name, 'Ana');
			const { accessToken, refreshToken } = tokens;
			await tokens.refreshAsync({ clientId }, discovery);
			equal([tokens.accessToken === accessToken, tokens.refreshToken === refreshToken], [false, false]);
			await AuthSession.revokeAsync({ clientId, token: tokens.accessToken }, discovery);
			await fails(() => AuthSession.fetchUserInfoAsync(tokens, discovery), /over/);
			// A code works once.
			await fails(() => AuthSession.exchangeCodeAsync(code, discovery), /invalid_grant/);
		},
		'cannot use a code without its verifier': async () => {
			const { code, discovery } = await login('ana');
			await fails(() => AuthSession.exchangeCodeAsync({ ...code, codeVerifier: 'x' }, discovery), /code_verifier/);
		},
		'hears that the user said no': async () => {
			const { result } = await login('nobody');
			equal('errorCode' in result && result.errorCode, 'access_denied');
		},
		'gets a session from its server for a code': async () => {
			await send('/api/session', 'DELETE');
			equal(await user(), null);
			const { code } = await login('ana', { clientId: 'example-server' });
			equal((await send('/api/session/code', 'POST', { ...code, code: 'other' })).status, 401);
			equal(await user(), null);
			equal((await send('/api/session/code', 'POST', code)).status, 200);
			equal((await user()).name, 'Ana');
			await send('/api/session', 'DELETE');
			equal(await user(), null);
		},
		'gets a session from its server for an ID token': async () => {
			const { nonce } = await (await fetch('/api/session/id-token')).json();
			const { code, discovery } = await login('ana', { extraParams: { nonce } });
			const { idToken } = await AuthSession.exchangeCodeAsync(code, discovery);
			equal((await send('/api/session/id-token', 'POST', { idToken })).status, 200);
			equal((await user()).name, 'Ana');
			// The server took the nonce, so nobody can use the token again.
			equal((await send('/api/session/id-token', 'POST', { idToken })).status, 401);
			await send('/api/session', 'DELETE');
		},
		'has no login from before': async () => {
			equal(await AuthSession.getPendingAuthRequestAsync(), null);
		}
	};
	let isStarted = $state(isPhone);
</script>

{#if isStarted}
	<Checks title="auth-session" {checks} />
{:else}
	<!-- A website may only open a window after a tap. -->
	<View class="p-4" ontap={() => (isStarted = true)}><Text>Tap to start</Text></View>
{/if}
