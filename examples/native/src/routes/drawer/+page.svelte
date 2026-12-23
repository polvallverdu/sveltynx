<script lang="ts">
	import { DrawerHost, Icon } from '@sveltynx/kit/components';
	import Button from '#lib/components/ui/Button.svelte';
	import Header from '#lib/components/ui/Header.svelte';

	let open = $state(false);
	const menu = 'M4 6h16M4 12h16M4 18h16';
	const close = 'M6 6l12 12M18 6L6 18';
</script>

<DrawerHost bind:open class="bg-secondary">
	{#snippet drawer()}
		<view class="flex-1 p-5">
			<text class="text-lg font-bold text-foreground">Drawer panel</text>
			<view class="absolute right-4 top-12 z-10">
				<Button size="icon" aria-label="Close drawer" ontap={() => (open = false)}>
					{#snippet icon()}<Icon path={close} class="text-primary-foreground" />{/snippet}
				</Button>
			</view>
		</view>
	{/snippet}
	<Header title="Drawer" back="/" />
	<view class="flex-1 p-5">
		<text class="w-48 text-lg text-foreground" text-maxline={2}>
			This example limits this text to two lines. This last sentence should be clipped by the line limit.
		</text>
		<view class="absolute right-4 top-4 z-10">
			<Button size="icon" aria-label="Open drawer" ontap={() => (open = true)}>
				{#snippet icon()}<Icon path={menu} class="text-primary-foreground" />{/snippet}
			</Button>
		</view>
	</view>
</DrawerHost>
