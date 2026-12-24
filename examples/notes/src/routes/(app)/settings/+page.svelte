<script lang="ts">
	import { confirm } from '@sveltynx/dialogs';
	import { Button, Header, ScrollView, Segments, Text, View } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';
	import { device, theme } from 'sveltynx/device';
	import { page } from '$app/state';
	import { deleteAccount, getDevices, hasPassword, signOut, signOutDevice } from '#lib/account.remote.ts';
	import { getApp, reasonOf } from '#lib/app.svelte.ts';
	import Input from '#lib/components/ui/Input.svelte';
	import { when } from '#lib/dates.ts';
	import { say } from '#lib/notice.svelte.ts';

	const { outbox } = getApp();
	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;

	const user = $derived(page.data.user);
	const devices = getDevices();
	const withPassword = hasPassword();
	let isDeleting = $state(false);

	async function out(id: string | null) {
		try {
			await signOutDevice(id).updates(
				devices.withOverride((list) => list.filter((it) => it.isThis || (id !== null && it.id !== id)))
			);
		} catch (error) {
			say(reasonOf(error).message);
		}
	}

	/** Sends what waits, and asks if something would be lost. */
	async function leave(submit: () => Promise<unknown>) {
		await outbox?.flush();
		const waiting = outbox?.waiting ?? 0;
		const notes = waiting === 1 ? 'One note is' : `${waiting} notes are`;
		if (user?.isGuest) {
			const isSure = await confirm('Delete the notes of this guest?', 'Without an account nobody can come back to them.', {
				ok: 'Delete them',
				destructive: true
			});
			if (!isSure) return;
		} else if (waiting) {
			const isSure = await confirm(`${notes} not sent yet`, 'They stay on this device, and are sent when you sign in here again.', {
				ok: 'Sign out'
			});
			if (!isSure) return;
		}
		if (user?.isGuest || !waiting) outbox?.clear();
		await submit();
	}
</script>

{#snippet part(title: string, content: Snippet)}
	<View class="flex flex-row">
		<View class="w-14 shrink-0 border-r border-margin md:w-16"></View>
		<View class="flex min-w-0 max-w-xl flex-1 flex-col gap-3 border-b border-border px-4 py-6">
			<Text class="font-strong text-xl text-foreground" role="heading" aria-level="2">{title}</Text>
			{@render content()}
		</View>
	</View>
{/snippet}

{#snippet account()}
	{#if user?.isGuest}
		<Text class="text-[17px] leading-normal text-foreground">
			You are a guest. Your notes are gone 30 days after your last visit, or when you sign out.
		</Text>
		<View class="flex flex-row flex-wrap gap-2">
			<Button href="/sign-up">Keep them with an account</Button>
			<Button href="/sign-in" variant="outline">I have one</Button>
		</View>
	{:else}
		<Text class="text-[17px] text-foreground">{user?.name}</Text>
		<Text class="text-base text-muted-foreground">{user?.email}</Text>
	{/if}
	<form {...signOut.enhance(({ submit }) => leave(submit))} class="flex flex-row">
		<Button type="submit" variant="outline">Sign out</Button>
	</form>
{/snippet}

{#snippet look()}
	<Segments items={looks} value={theme.choice} onchange={(choice) => (theme.choice = choice)} />
{/snippet}

{#snippet places()}
	{#if devices.error && !devices.current}
		<Text class="text-base text-muted-foreground">{reasonOf(devices.error).message}</Text>
	{/if}
	{#each devices.current ?? [] as item (item.id)}
		<View class="flex min-h-12 flex-row items-center gap-3">
			<View class="min-w-0 flex-1">
				<Text class="text-[17px] text-foreground">{item.name}</Text>
				<Text class="text-[15px] text-muted-foreground">{item.isThis ? 'This one' : `Seen ${when(item.seen.getTime())}`}</Text>
			</View>
			{#if !item.isThis}
				<Button variant="ghost" aria-label="Sign out {item.name}" ontap={() => out(item.id)}>Sign out</Button>
			{/if}
		</View>
	{/each}
	{#if (devices.current?.length ?? 0) > 2}
		<View class="flex flex-row"><Button variant="outline" ontap={() => out(null)}>Sign out all others</Button></View>
	{/if}
{/snippet}

{#snippet end()}
	<Text class="text-base leading-normal text-muted-foreground">
		Deletes your notes, pictures, labels and logins from the server, at once and for good.
	</Text>
	{#if !isDeleting && device.platform !== 'web'}
		<View class="flex flex-row"><Button variant="outline" ontap={() => (isDeleting = true)}>Delete my account</Button></View>
	{:else}
		<form
			{...deleteAccount.enhance(async ({ submit }) => {
				if (!(await confirm('Delete the account?', 'Nobody can bring it back.', { ok: 'Delete it', destructive: true }))) return;
				if (await submit()) outbox?.clear();
			})}
			class="flex flex-col gap-3"
		>
			{#if withPassword.current !== false}
				<Input
					{...deleteAccount.fields._password.as('password')}
					label="Your password"
					autocomplete="current-password"
					error={deleteAccount.fields.allIssues()?.[0]?.message}
				/>
			{/if}
			<View class="flex flex-row"><Button type="submit" variant="destructive" disabled={deleteAccount.pending > 0}>Delete my account</Button></View>
		</form>
	{/if}
{/snippet}

<View class="flex h-full min-h-0 flex-col">
	<Header title="Settings" back="/" native={device.platform === 'ios' && device.window.width >= 768 ? false : undefined} class="sticky top-0 z-10 bg-background px-2" />
	<ScrollView class="min-h-0 flex-1">
		{@render part('Account', account)}
		{@render part('Colors', look)}
		{#if !user?.isGuest}
			{@render part('Signed in', places)}
			{@render part('Delete the account', end)}
		{/if}
		<View class="flex min-h-20 flex-row"><View class="w-14 shrink-0 border-r border-margin md:w-16"></View></View>
	</ScrollView>
</View>
