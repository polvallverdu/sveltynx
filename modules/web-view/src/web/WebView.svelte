<script>
	import { onMount } from 'svelte';
	import { htmlDocument, SHIM_KEY } from '../frame.js';
	import { sourceOrigin, trustedOrigins } from '../rules.js';

	const props = $props();

	let frame = $state.raw();
	let isFirstLoading = $state(true);

	const isHtml = $derived(Boolean(props.source && 'html' in props.source));
	const src = $derived(props.source && 'uri' in props.source ? props.source.uri : undefined);
	const srcdoc = $derived(
		isHtml
			? htmlDocument(props.source, {
					before: props.injectedJavaScriptBeforeContentLoaded,
					after: props.injectedJavaScript
				})
			: undefined
	);
	// What the app trusts. An `html` page has no origin of its own in a sandbox: it is known by its frame.
	const origins = $derived(trustedOrigins(props.source, props.messagingOrigins));

	/** A page of the app's own origin can be reached; another one only through messages. */
	function sameOrigin() {
		try {
			return frame?.contentWindow?.location.href ? frame.contentWindow : null;
		} catch {
			return null;
		}
	}

	const nativeEvent = (extra = {}) => {
		const own = sameOrigin();
		return {
			url: own?.location.href ?? src ?? 'about:srcdoc',
			title: own?.document.title ?? '',
			loading: false,
			canGoBack: false,
			canGoForward: false,
			...extra
		};
	};

	/** Talks to the little script that `htmlDocument` put in an `html` page. */
	const toShim = (message) => frame?.contentWindow?.postMessage({ [SHIM_KEY]: message }, '*');

	const unsupported = (what) => {
		throw new Error(`${what} is not possible on the web for a page of another origin`);
	};

	export const goBack = () =>
		isHtml ? toShim({ back: true }) : (sameOrigin() ?? unsupported('goBack')).history.back();
	export const goForward = () =>
		isHtml ? toShim({ forward: true }) : (sameOrigin() ?? unsupported('goForward')).history.forward();
	export const reload = () => {
		if (!frame) return;
		if (isHtml) frame.srcdoc = srcdoc;
		else frame.src = src;
	};
	export const stopLoading = () => sameOrigin()?.stop();
	export const postMessage = (data) => {
		if (isHtml) return toShim({ data: String(data) });
		const origin = sourceOrigin(props.source);
		if (origin) frame?.contentWindow?.postMessage(String(data), origin);
	};
	export const injectJavaScript = (script) => {
		if (isHtml) return toShim({ script: String(script) });
		const own = sameOrigin() ?? unsupported('injectJavaScript');
		own.eval(String(script));
	};
	export const requestFocus = () => frame?.focus();
	export const clearCache = () => {};
	export const clearHistory = () => {};

	onMount(() => {
		const listen = (event) => {
			if (!frame || event.source !== frame.contentWindow) return;
			let data = event.data;
			if (isHtml) {
				// The sandbox gives the page the origin "null", so the frame is how it is known.
				if (!data || typeof data !== 'object' || !(SHIM_KEY in data)) return;
				data = data[SHIM_KEY];
			} else if (!origins.includes(event.origin)) {
				return;
			}
			props.onmessage?.({ nativeEvent: nativeEvent({ data: String(data) }) });
		};
		window.addEventListener('message', listen);
		return () => window.removeEventListener('message', listen);
	});

	function loaded() {
		isFirstLoading = false;
		const own = sameOrigin();
		if (own && !isHtml) {
			// A page of the app's own origin gets what a phone would give it.
			// Made in the page, so that its messages come from the page's window.
			own.eval(
				'window.ReactNativeWebView = window.ReactNativeWebView || { postMessage: function (data) { parent.postMessage(String(data), location.origin); } };'
			);
			if (props.injectedJavaScript) own.eval(props.injectedJavaScript);
		}
		const event = { nativeEvent: nativeEvent() };
		props.onload?.(event);
		props.onloadend?.(event);
		props.onnavigationstatechange?.(event.nativeEvent);
	}

	$effect(() => {
		if (src === undefined && srcdoc === undefined) return;
		props.onloadstart?.({ nativeEvent: nativeEvent({ url: src ?? 'about:srcdoc', loading: true }) });
	});
</script>

<div class={props.class ?? ''} style={props.style ?? ''} class:sveltynx-web-view={true}>
	<iframe
		bind:this={frame}
		title={props.title ?? 'web page'}
		{src}
		{srcdoc}
		sandbox={isHtml
			? 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals'
			: undefined}
		allow={props.allow}
		referrerpolicy="strict-origin-when-cross-origin"
		onload={loaded}
	></iframe>
	{#if isFirstLoading && props.loading}
		<div class="sveltynx-web-view-over">{@render props.loading()}</div>
	{/if}
</div>

<style>
	/* No weight, so that the page's own classes win. */
	:where(.sveltynx-web-view) {
		position: relative;
		display: flex;
	}
	:where(.sveltynx-web-view) > iframe {
		flex: 1;
		width: 100%;
		height: 100%;
		border: 0;
	}
	.sveltynx-web-view-over {
		position: absolute;
		inset: 0;
	}
</style>
