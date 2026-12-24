<!-- A thin line between things. -->
<script lang="ts">
	import { View } from '@sveltynx/kit/components';

	interface Props {
		/** `vertical` goes between the children of a `flex-row`. */
		orientation?: 'horizontal' | 'vertical';
		class?: string;
	}
	let { orientation = 'horizontal', class: className = '' }: Props = $props();
</script>

<View
	class="bg-border {orientation === 'vertical' ? 'w-px self-stretch' : 'h-px w-full'} {className}"
	aria-hidden="true"
/>
