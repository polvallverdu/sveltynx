<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { device } from 'sveltynx/device';
	import { Button, Image, ScrollView, Text, View } from '@sveltynx/kit/components';
	import Input from '#lib/components/ui/Input.svelte';
	import logo from '#lib/assets/logo.png';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let name = $state('');
	let password = $state('');
	let sending = $state(false);

	const send: SubmitFunction = () => {
		sending = true;
		return async ({ update }) => {
			await update({ reset: false });
			sending = false;
		};
	};
</script>

<ScrollView class="h-full">
	<View class="screen mx-auto flex w-full max-w-md flex-col px-6" class:desktop={device.platform === 'desktop'}>
		<Image src={logo} class="h-16 w-16" />
		<Text class="mt-4 text-3xl font-bold text-foreground" role="heading" aria-level="1">Notes</Text>
		<Text class="mb-6 mt-1 text-base text-muted-foreground">A new name makes a new account.</Text>
		<form method="POST" use:enhance={send} class="flex flex-col gap-4">
			<Input
				name="name"
				label="Name"
				bind:value={name}
				error={form?.errors?.name}
				autocapitalize="none"
				autocomplete="username"
			/>
			<Input
				name="password"
				type="password"
				label="Password"
				bind:value={password}
				error={form?.errors?.password}
				autocomplete="current-password"
			/>
			<Button type="submit" disabled={sending}>{sending ? 'One moment…' : 'Continue'}</Button>
		</form>
	</View>
</ScrollView>

<style>
	.screen {
		padding-top: calc(var(--safe-top) + 72px);
	}
	.screen.desktop {
		width: 100%;
		max-width: 420px;
		margin: 0 auto;
		padding-top: 48px;
	}
</style>
