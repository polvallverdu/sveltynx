<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import Input from '#lib/components/ui/Input.svelte';

	let name = $state('');
	let password = $state('');
</script>

<View class="flex flex-col gap-4 p-4">
	<Input name="name" label="Name" bind:value={name} autocapitalize="none" autocomplete="username" />
	<Input
		name="password"
		type="password"
		label="Password"
		bind:value={password}
		error="Use at least 8 letters or numbers"
	/>
</View>
