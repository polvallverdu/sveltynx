<script lang="ts">
	import { Button, DrawerHost, Header, Icon, Text, View } from '@sveltynx/kit/components';

	let open = $state(false);
	const menu = 'M4 6h16M4 12h16M4 18h16';
	const close = 'M6 6l12 12M18 6L6 18';
</script>

<DrawerHost bind:open class="bg-secondary">
	{#snippet drawer()}
		<View class="flex-1 p-5">
			<Text class="text-lg font-bold text-foreground">Drawer panel</Text>
			<View class="absolute right-4 top-12 z-10">
				<Button size="icon" aria-label="Close drawer" ontap={() => (open = false)}>
					{#snippet icon()}<Icon path={close} class="text-primary-foreground" />{/snippet}
				</Button>
			</View>
		</View>
	{/snippet}
	<Header title="Drawer" back="/" />
	<View class="flex-1 p-5">
		<Text class="w-48 text-lg text-foreground" maxLines={2}>
			This example limits this text to two lines. This last sentence should be clipped by the line limit.
		</Text>
		<View class="absolute right-4 top-4 z-10">
			<Button size="icon" aria-label="Open drawer" ontap={() => (open = true)}>
				{#snippet icon()}<Icon path={menu} class="text-primary-foreground" />{/snippet}
			</Button>
		</View>
	</View>
</DrawerHost>
