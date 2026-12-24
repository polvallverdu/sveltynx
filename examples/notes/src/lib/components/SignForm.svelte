<!-- The two forms for an account, which differ in little. They work without JavaScript. -->
<script lang="ts">
	import { Button, Header, ScrollView, Text, View } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { signIn, signUp } from '#lib/account.remote.ts';
	import { getApp } from '#lib/app.svelte.ts';
	import GitHub from './GitHub.svelte';
	import Input from './ui/Input.svelte';

	const app = getApp();
	let { kind, children }: { kind: 'in' | 'up'; children?: Snippet } = $props();

	const isNew = $derived(kind === 'up');
	const form = $derived(kind === 'up' ? signUp : signIn);
	const { email, _password: password } = $derived(form.fields);
	const isGuest = $derived(page.data.user?.isGuest);
	const issueOf = (field: { issues(): { message: string }[] | undefined }) => field.issues()?.[0]?.message;
	/** A guest's last words go out first, as they belong to the guest. */
	async function send(submit: () => Promise<unknown>) {
		const { outbox } = app;
		await outbox?.flush();
		await submit();
		if (outbox && page.data.user?.id !== outbox.user && !outbox.waiting) outbox.clear();
	}

	/** What is wrong with no field in particular. */
	const problem = $derived(form.fields.allIssues()?.find(({ path }) => !path?.length)?.message);
</script>

<View class="flex h-full flex-col">
	<Header title={isNew ? 'Make an account' : 'Sign in'} back={isGuest ? '/settings' : '/welcome'} class="px-2" />
	<ScrollView class="min-h-0 flex-1">
		<View class="flex min-h-full flex-row">
			<View class="w-14 shrink-0 border-r border-margin md:w-16"></View>
			<View class="flex min-w-0 max-w-md flex-1 flex-col gap-5 px-4 pb-8 pt-4">
				{@render children?.()}
				<form {...form.enhance(({ submit }) => send(submit))} class="flex flex-col gap-4">
					{#if isNew}
						<Input {...signUp.fields.name.as('text')} label="Your name" autocomplete="name" error={issueOf(signUp.fields.name)} />
					{/if}
					<Input {...email.as('email')} label="Email" autocomplete="email" autocapitalize="none" error={issueOf(email)} />
					<Input
						{...password.as('password')}
						label="Password"
						autocomplete={isNew ? 'new-password' : 'current-password'}
						error={issueOf(password)}
					/>
					{#if isNew}
						<Text class="text-[15px] leading-normal text-muted-foreground">
							At least 10 letters. This app never sends email, so nobody can give you a new password: keep it in a
							password manager.
						</Text>
					{/if}
					{#if problem}<Text class="text-base text-destructive" role="alert">{problem}</Text>{/if}
					<Button type="submit" disabled={form.pending > 0}>{isNew ? 'Make the account' : 'Sign in'}</Button>
				</form>
				<GitHub />
				<a href={isNew ? '/sign-in' : '/sign-up'} class="py-2">
					<Text class="text-base text-primary underline">{isNew ? 'I have an account' : 'I have no account yet'}</Text>
				</a>
			</View>
		</View>
	</ScrollView>
</View>
