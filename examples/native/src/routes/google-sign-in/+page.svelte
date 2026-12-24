<!-- To try the button, set VITE_GOOGLE_CLIENT_ID to the Web client of your own Google project. -->
<script lang="ts">
	import { GoogleSignin, isErrorWithCode, isSuccessResponse, type SignInSilentlyResponse } from '@sveltynx/google-sign-in';
	import { device } from 'sveltynx/device';
	import { Button, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const webClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '1-example.apps.googleusercontent.com';

	let message = $state('');
	async function ask(body: () => Promise<SignInSilentlyResponse>) {
		try {
			const response = await body();
			message = isSuccessResponse(response) ? `${response.data.user.name} signed in` : response.type;
		} catch (error) {
			message = isErrorWithCode(error) ? `${error.code}: ${error.message}` : String(error);
		}
		console.info(`CHECK NOTE google-sign-in: ${message}`);
	}

	const checks = {
		'is there on Android only': () => equal(GoogleSignin.isAvailable, device.platform === 'android'),
		'wants to know the project': async () => {
			await fails(() => GoogleSignin.signIn(), GoogleSignin.isAvailable ? /configure/ : /auth-session/);
			GoogleSignin.configure({ webClientId });
		},
		'finds Google Play services': async () => {
			if (GoogleSignin.isAvailable) equal(await GoogleSignin.hasPlayServices(), true);
		},
		'signs out': async () => {
			if (GoogleSignin.isAvailable) equal(await GoogleSignin.signOut(), null);
		}
	};
</script>

<Checks title="google-sign-in" {checks}>
	<Text>{message}</Text>
	<Button ontap={() => ask(() => GoogleSignin.signIn())}>Sign in with Google</Button>
	<Button variant="outline" ontap={() => ask(() => GoogleSignin.signInSilently())}>Sign in without a question</Button>
</Checks>
