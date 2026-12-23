<!--
	The screens of an app of several pages, each on top of the one before it. The one below stays, with
	its scroll and its `$state`, as on a phone. There the system moves them; here a style does.
-->
<script lang="ts">
	import type { App, Screen } from '#lib/app.ts';
	import { opened } from '#lib/opened.svelte.ts';

	interface Props {
		app: App;
		first: Screen;
	}
	let { app, first }: Props = $props();

	// svelte-ignore state_referenced_locally
	let screens = $state.raw([first]);
	let leaving = $state.raw<Screen>();

	function back(): boolean {
		if (screens.length < 2) return false;
		leaving = screens.at(-1);
		screens = screens.slice(0, -1);
		setTimeout(() => (leaving = undefined), 220);
		return true;
	}

	$effect(() => {
		opened.go = async (url, replace) => {
			const next = await app.screen(url);
			if (!next) return false;
			screens = [...(replace ? screens.slice(0, -1) : screens), next];
			return true;
		};
		opened.back = back;
		return () => {
			opened.go = undefined;
			opened.back = undefined;
		};
	});

	const Layout = $derived(app.layout as import('svelte').Component<{ children: import('svelte').Snippet }>);
</script>

{#snippet stack()}
	<div class="screens">
		{#each leaving ? [...screens, leaving] : screens as screen, index (screen.id)}
			{@const Page = screen.component}
			<div
				class="screen bg-background"
				class:pushed={index > 0}
				class:leaving={screen === leaving}
				inert={screen !== screens.at(-1)}
			>
				<Page />
			</div>
		{/each}
	</div>
{/snippet}

{#if Layout}<Layout children={stack} />{:else}{@render stack()}{/if}

<style>
	.screens {
		position: relative;
		flex: 1;
		width: 100%;
		height: 100%;
		min-height: 0;
		overflow: hidden;
	}
	.screen {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		transition: transform 200ms ease-in;
	}
	.pushed {
		animation: push 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
		box-shadow: 0 0 24px rgb(0 0 0 / 0.15);
	}
	.leaving {
		transform: translateX(100%);
	}
	@keyframes push {
		from {
			transform: translateX(100%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.screen {
			transition: none;
			animation: none;
		}
	}
</style>
