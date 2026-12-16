<script>
	import { enhance } from '$app/forms';
	import Button from '#lib/components/ui/Button.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import logo from '#lib/assets/logo.png';

	let { form } = $props();
	let name = $state('');
	let password = $state('');
	let sending = $state(false);

	function send() {
		sending = true;
		return async ({ update }) => {
			await update({ reset: false });
			sending = false;
		};
	}
</script>

<scroll-view scroll-orientation="vertical" class="h-full">
	<view class="screen flex flex-col px-6">
		<image src={logo} class="h-16 w-16" />
		<text class="mt-4 text-3xl font-bold text-foreground" role="heading">Notes</text>
		<text class="mb-6 mt-1 text-base text-muted-foreground">A new name makes a new account.</text>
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
	</view>
</scroll-view>

<style>
	.screen {
		padding-top: calc(var(--safe-top) + 72px);
	}
</style>
