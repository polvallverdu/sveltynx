<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { Button, Header, ScrollView, View } from '@sveltynx/kit/components';
	import Input from '#lib/components/ui/Input.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let name = $state('');
	let password = $state('');
	let isNew = $state(false);
	let sending = $state(false);

	const send: SubmitFunction = () => {
		sending = true;
		return async ({ update }) => {
			await update({ reset: false });
			sending = false;
		};
	};
</script>

<View class="screen">
	<Header title={isNew ? 'New account' : 'Sign in'} back="/" />
	<ScrollView class="fill">
		<View class="content">
			<form
				method="POST"
				action={isNew ? '?/signUp' : '?/signIn'}
				use:enhance={send}
				class="form"
			>
				<Input
					name="name"
					label="Name"
					bind:value={name}
					error={form?.errors.name}
					autocapitalize="none"
					autocomplete="username"
				/>
				<Input
					name="password"
					type="password"
					label="Password"
					bind:value={password}
					error={form?.errors.password}
					autocomplete={isNew ? 'new-password' : 'current-password'}
				/>
				<Button type="submit" disabled={sending}>{isNew ? 'Create the account' : 'Sign in'}</Button>
			</form>
			<Button variant="ghost" ontap={() => (isNew = !isNew)}>
				{isNew ? 'I have an account' : 'Create an account'}
			</Button>
		</View>
	</ScrollView>
</View>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
