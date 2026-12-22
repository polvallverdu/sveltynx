<!-- Lies over a map. It goes to the journal if no screen is under this one. -->
<script lang="ts">
	import { Icon } from '@sveltynx/kit/components';
	import { arrowLeft } from '#lib/icons.ts';

	let { class: className = '' }: { class?: string } = $props();

	function leave(event: Event) {
		if (history.length < 2) return;
		event.preventDefault();
		history.back();
	}
</script>

<a
	href="/"
	aria-label="Back"
	class="flex h-12 w-12 items-center justify-center rounded-full border border-input bg-background active:opacity-80 {className}"
	style="margin-top: var(--safe-top)"
	ontap={leave}
>
	<Icon path={arrowLeft} class="text-foreground" />
</a>
