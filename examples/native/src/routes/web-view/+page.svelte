<script lang="ts">
	import { page } from '$app/state';
	import { WebView, type WebViewProps } from '@sveltynx/web-view';
	import { device } from 'sveltynx/device';
	import Button from '#lib/components/ui/Button.svelte';
	import Checks from '#lib/Checks.svelte';
	import { equal, later, waitFor } from '#lib/checks.ts';

	const isPhone = device.platform !== 'web';
	const server = page.url.origin;
	// The same server under another name is another origin.
	const other = server.replace('localhost', '127.0.0.1');
	const bridge = `${server}/web-view/bridge.html`;
	// A closing script tag here would end this component's own script.
	const HTML = [
		'<!doctype html><title>made here</title><script>',
		'addEventListener("message", (e) => ReactNativeWebView.postMessage("echo:" + e.data));',
		'onload = () => ReactNativeWebView.postMessage("ready:" + (window.early || "late"));',
		'</scr' + 'ipt>'
	].join('');

	type Seen = { type: string; detail: Record<string, unknown> };
	let seen: Seen[] = [];
	let shown = $state.raw<{ key: number; props: WebViewProps } | null>(null);
	let view = $state.raw<WebView>();
	let key = 0;

	const record = (type: string) => (event: { nativeEvent: object }) => {
		seen.push({ type, detail: event.nativeEvent as Record<string, unknown> });
		console.info(`CHECK NOTE web-view ${type} ${JSON.stringify(event.nativeEvent).slice(0, 160)}`);
	};
	/** Shows a new view with these props, and forgets what the last one did. */
	function show(props: WebViewProps) {
		seen = [];
		shown = { key: ++key, props };
	}
	/** Loads another address in the same view, as a new `source` does. */
	function navigate(uri: string) {
		if (shown) shown = { key: shown.key, props: { ...shown.props, source: { uri } } };
	}
	const messages = () => seen.filter(({ type }) => type === 'message').map(({ detail }) => detail.data);
	const has = (type: string, test: (detail: Record<string, unknown>) => boolean = () => true) =>
		seen.some((one) => one.type === type && test(one.detail));
	const urlOf = (type: string) => seen.findLast((one) => one.type === type)?.detail.url;
	const asked: string[] = [];

	const checks = {
		'an html page talks both ways': async () => {
			show({
				source: { html: HTML },
				injectedJavaScriptBeforeContentLoaded: 'window.early = "early";',
				injectedJavaScript: 'ReactNativeWebView.postMessage("injected:" + document.title);'
			});
			await waitFor('ready', () => messages().includes('ready:early'));
			await waitFor('the injected script', () => messages().includes('injected:made here'));
			view?.postMessage('hi');
			await waitFor('echo', () => messages().includes('echo:hi'));
			view?.injectJavaScript('ReactNativeWebView.postMessage("later:" + (1 + 1))');
			await waitFor('injectJavaScript', () => messages().includes('later:2'));
		},
		'a page from the server talks both ways': async () => {
			show({ source: { uri: bridge }, injectedJavaScriptBeforeContentLoaded: 'window.early = "early";' });
			if (isPhone) {
				await waitFor('ready', () => messages().includes(`ready:${server}:early`), 10000);
				equal(has('load', (detail) => detail.title === 'bridge object early'), true);
			} else {
				// A browser lets the app reach a page of its own origin only once it has loaded.
				await waitFor('the page', () => has('load'), 10000);
			}
			view?.postMessage('hi');
			await waitFor('echo', () => messages().includes('echo:hi'));
		},
		'another origin gets no bridge and no scripts': async () => {
			show({
				source: { uri: `${bridge}?go=${encodeURIComponent(`${other}/web-view/bridge.html`)}` },
				injectedJavaScriptBeforeContentLoaded: 'window.early = "early";'
			});
			if (isPhone) {
				await waitFor('the other page', () => has('load', (detail) => String(detail.url).startsWith(other)), 10000);
				await later(300);
				equal(seen.findLast((one) => one.type === 'load')?.detail.title, 'bridge undefined late');
			} else {
				// A browser does not tell where a frame of another origin went: it loads twice.
				await waitFor('the other page', () => seen.filter(({ type }) => type === 'load').length >= 2, 10000);
				await later(300);
			}
			equal(messages().filter((data) => String(data).includes(other)), []);
			view?.postMessage('hi');
			await later(300);
			equal(messages().includes('echo:hi'), false);
		},
		'asks before it opens an address': async () => {
			if (!isPhone) return;
			const blocked = `${server}/web-view/bridge.html?blocked`;
			show({
				source: { uri: `${bridge}?go=${encodeURIComponent(blocked)}` },
				onshouldstartloadwithrequest: async ({ url }) => {
					asked.push(url);
					await later(50);
					return !url.includes('blocked');
				}
			});
			await waitFor('the question', () => asked.includes(blocked), 10000);
			await later(500);
			equal(has('loadstart', (detail) => detail.url === blocked), false);
			const allowed = `${server}/web-view/bridge.html?allowed`;
			show({
				source: { uri: `${bridge}?go=${encodeURIComponent(allowed)}` },
				onshouldstartloadwithrequest: ({ url }) => url.includes('allowed')
			});
			await waitFor('the allowed page', () => has('load', (detail) => detail.url === allowed), 10000);
		},
		'goes back and forward': async () => {
			if (!isPhone) return;
			const second = `${server}/web-view/bridge.html?second`;
			show({ source: { uri: bridge } });
			await waitFor('the page', () => has('load', (detail) => detail.url === bridge), 10000);
			// A script's navigation right after a load replaces the page in Chromium's history.
			navigate(second);
			await waitFor('the second page', () => has('load', (detail) => detail.url === second && detail.canGoBack === true), 10000);
			view?.goBack();
			await waitFor('back', () => has('navigationstatechange', (detail) => detail.url === bridge && detail.canGoForward === true));
			view?.goForward();
			await waitFor('forward', () => urlOf('navigationstatechange') === second);
		},
		'says when a page cannot load': async () => {
			if (!isPhone) return;
			show({ source: { uri: 'http://localhost:1/' } });
			await waitFor('the error', () => has('error'), 10000);
			equal(has('load'), false);
		},
		'says when the server answers with an error': async () => {
			if (!isPhone) return;
			show({ source: { uri: `${server}/web-view/missing.html` } });
			await waitFor('the error', () => has('httperror', (detail) => detail.statusCode === 404), 10000);
		},
		'opens no files': async () => {
			if (!isPhone) return;
			show({ source: { uri: 'file:///system/etc/hosts' } });
			await waitFor('the error', () => has('error', (detail) => /allowFileAccess/.test(String(detail.description))));
		},
		'shares the cookies of fetch when asked': async () => {
			if (!isPhone) return;
			await fetch(`${server}/api/cookie?set=shared=${Date.now() % 1000}`);
			show({ source: { uri: `${server}/api/cookie` } });
			await waitFor('the page', () => has('load'), 10000);
			const own = String(seen.findLast((one) => one.type === 'load')?.detail.title);
			show({ source: { uri: `${server}/api/cookie` }, sharedCookiesEnabled: true });
			await waitFor('the shared page', () => has('load'), 10000);
			const shared = String(seen.findLast((one) => one.type === 'load')?.detail.title);
			console.info(`CHECK NOTE web-view cookies: own "${own}", shared "${shared}"`);
			equal(/shared=/.test(shared), true);
		},
		'forgets in incognito': async () => {
			if (!isPhone) return;
			show({ source: { uri: `${server}/api/cookie?set=kept=yes` } });
			await waitFor('the page', () => has('load'), 10000);
			show({ source: { uri: `${server}/api/cookie` }, incognito: true });
			await waitFor('the incognito page', () => has('load') || has('error'), 10000);
			const title = String(seen.findLast((one) => one.type === 'load')?.detail.title ?? 'failed');
			console.info(`CHECK NOTE web-view incognito: ${title}`);
			equal(/kept=yes/.test(title), false);
		}
	};
</script>

<Checks title="web-view" {checks}>
	<view class="h-96 overflow-hidden rounded-xl border border-border">
		{#if shown}
			{#key shown.key}
				<WebView
					bind:this={view}
					class="h-full w-full"
					{...shown.props}
					onloadstart={record('loadstart')}
					onload={record('load')}
					onerror={record('error')}
					onhttperror={record('httperror')}
					onmessage={record('message')}
					onnavigationstatechange={(navigation) => record('navigationstatechange')({ nativeEvent: { ...navigation } })}
					onfiledownload={record('filedownload')}
					onopenwindow={record('openwindow')}
				/>
			{/key}
		{/if}
	</view>
	<Button variant="outline" ontap={() => show({ source: { uri: bridge } })}>Show the test page</Button>
	<Button variant="outline" ontap={() => show({ source: { uri: 'https://example.com' } })}>Show example.com</Button>
</Checks>
