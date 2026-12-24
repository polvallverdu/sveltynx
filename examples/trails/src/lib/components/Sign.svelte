<!-- A yellow plate with a point, as on the posts along a trail. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Shape, View } from '@sveltynx/kit/components';

	interface Props {
		children: Snippet;
		class?: string;
	}
	let { children, class: className = '' }: Props = $props();
</script>

<View class="flex flex-row items-stretch {className}">
	<View class="flex min-w-0 flex-1 flex-row items-center justify-center bg-primary pl-5 pr-2">
		{@render children()}
	</View>
	<!-- Its first pixel lies over the plate, so no line shows between them. -->
	<Shape viewBox="0 0 16 40" path="M0 0H1L16 20L1 40H0Z" fill class="-ml-px w-4 shrink-0 self-stretch text-primary" />
</View>
