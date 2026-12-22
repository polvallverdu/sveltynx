<!--
	Runs the code of the docs' playground (website/src/components/Playground.astro). A link can bring
	a stranger's code, so that page shows this one in a frame with `sandbox="allow-scripts"`, where it
	has an origin of its own: it reaches neither the page around it nor the site's storage.
-->
<script lang="ts">
	import { flushSync, mount, unmount } from 'svelte';
	import { type Demo, loadDemo } from '#lib/demos.ts';
	import { followParent } from '#lib/frame.ts';
	import Opened from '#lib/Opened.svelte';
	import { opened } from '#lib/opened.svelte.ts';
	import Pair from '#lib/Pair.svelte';
	import type { Example, ExampleError } from '#lib/playground.ts';

	let stage = $state<HTMLElement>();
	let css = $state('');
	/** Without the sandbox, or on its own in a tab, it runs nothing. */
	let isApart = $state(true);
	let example: Example | undefined;
	let shown: ReturnType<typeof mount> | undefined;
	let latest = 0;

	/** A page that opens the drawer needs the layout that has it, and the other way round. */
	async function around(code: string): Promise<Partial<Demo>> {
		if (/<Drawer\b/.test(code)) return { page: (await loadDemo('drawer-layout'))?.page };
		if (/\bgetDrawer\(/.test(code)) return { layout: (await loadDemo('drawer-page'))?.layout };
		return {};
	}

	const say = (message: unknown) => parent.postMessage(message, location.origin);

	function report(kind: 'compile' | 'runtime', { message, line, column }: ExampleError) {
		say({ type: 'sveltynx:problem', kind, message, line, column });
	}
	function broke(error: unknown) {
		if (example) report('runtime', example.explain(error));
		else say({ type: 'sveltynx:problem', kind: 'runtime', message: String(error) });
	}

	async function run(code: string) {
		const id = ++latest;
		const [{ compileExample }, { tailwind }] = await Promise.all([
			import('#lib/playground.ts'),
			import('#lib/tailwind.ts')
		]);
		try {
			const [next, styles, pair] = await Promise.all([
				compileExample(code),
				tailwind(code),
				around(code)
			]);
			if (id !== latest) return;
			show(next, styles, pair);
		} catch (caught) {
			// The last code that worked stays.
			if (id === latest) report('compile', caught as ExampleError);
		}
	}

	/** Mounts it on its own, so an error in it leaves this page whole. */
	function show(next: Example, styles: string, { layout, page }: Partial<Demo>) {
		const before = shown;
		shown = undefined;
		if (before) void unmount(before).catch(() => {});
		stage!.replaceChildren();
		example = next;
		css = styles;
		opened.text = '';
		// First, as code that runs can already fail.
		say({ type: 'sveltynx:ran' });
		try {
			shown = mount(Pair, { target: stage!, props: { example: next.component, layout, page } });
			flushSync();
		} catch (error) {
			broke(error);
		}
	}

	$effect(() => {
		isApart = self.origin === 'null' && parent !== window;
		if (!isApart) return;
		const failed = (event: ErrorEvent) => broke(event.error ?? event.message);
		const refused = (event: PromiseRejectionEvent) => broke(event.reason);
		addEventListener('error', failed);
		addEventListener('unhandledrejection', refused);
		const leave = followParent(run);
		return () => {
			leave();
			removeEventListener('error', failed);
			removeEventListener('unhandledrejection', refused);
		};
	});
</script>

<svelte:head>
	<!-- After the build's own styles, so its order of the classes counts. -->
	{#if css}<svelte:element this={'style'}>{css}</svelte:element>{/if}
</svelte:head>

<view id="demo-root" class="flex h-screen flex-col">
	{#if !isApart}
		<text class="p-4 text-foreground">This page runs the code of the playground, and only there.</text>
	{/if}
	<div class="contents" bind:this={stage}></div>
	<Opened />
</view>
