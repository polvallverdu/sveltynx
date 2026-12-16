<script lang="ts">
	import * as SecureStore from '@sveltynx/secure-store';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const text = 'café "quotes" 🔑';
	const checks = {
		'is there': async () => equal(await SecureStore.isAvailableAsync(), true),
		'has nothing at first': async () => {
			await SecureStore.deleteItemAsync('token');
			equal(await SecureStore.getItemAsync('token'), null);
		},
		'keeps a value': async () => {
			await SecureStore.setItemAsync('token', text);
			equal(await SecureStore.getItemAsync('token'), text);
		},
		'reads and writes at once': () => {
			SecureStore.setItem('token', 'second');
			equal(SecureStore.getItem('token'), 'second');
		},
		'keeps services apart': async () => {
			await SecureStore.setItemAsync('token', 'other', { keychainService: 'work' });
			equal(SecureStore.getItem('token'), 'second');
			equal(SecureStore.getItem('token', { keychainService: 'work' }), 'other');
		},
		'keeps a long value': async () => {
			await SecureStore.setItemAsync('long', 'x'.repeat(100_000));
			equal((await SecureStore.getItemAsync('long'))?.length, 100_000);
		},
		deletes: async () => {
			for (const key of ['token', 'long']) await SecureStore.deleteItemAsync(key);
			equal(SecureStore.getItem('token'), null);
		},
		'refuses a wrong key': () => fails(() => SecureStore.getItemAsync('a b'), /letters/),
		'says if there is a fingerprint': () =>
			equal(typeof SecureStore.canUseBiometricAuthentication(), 'boolean')
	};
</script>

<Checks title="secure-store" {checks} />
