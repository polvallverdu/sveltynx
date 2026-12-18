<script lang="ts">
	import { Icon } from '@sveltynx/kit/components';
	import Button from '#lib/components/ui/Button.svelte';

	const plus = ['M12 5v14', 'M5 12h14'];
	let saved = $state(0);
</script>

<view class="flex flex-col gap-3 p-4">
	<Button ontap={() => saved++}>Save ({saved})</Button>
	<Button variant="secondary">Secondary</Button>
	<Button variant="outline">Outline</Button>
	<Button variant="ghost">Ghost</Button>
	<Button variant="destructive">Delete</Button>
	<Button size="lg">Large</Button>
	<Button size="sm" disabled>Small and disabled</Button>
	<Button href="/about">A link</Button>
	<Button size="icon" aria-label="New">
		{#snippet icon()}<Icon path={plus} class="text-primary-foreground" />{/snippet}
	</Button>
</view>
