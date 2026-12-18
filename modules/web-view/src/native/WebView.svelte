<script>
	import { elementId, nativeModule } from 'sveltynx/module';
	import { listenedEvents, messageScript, settingsOf } from '../rules.js';

	const props = $props();

	const source = $derived(props.source ? JSON.stringify(props.source) : null);
	const settings = $derived(JSON.stringify(settingsOf(props)));
	const listens = $derived(listenedEvents(props));

	let element = $state.raw();
	let isFirstLoading = $state(true);
	let failure = $state.raw(null);

	const module = nativeModule('WebView');
	const run = (method, ...args) => {
		if (!element) throw new Error('The view is not on the page yet');
		module.call(method, elementId(element), ...args);
	};
	export const goBack = () => run('goBack');
	export const goForward = () => run('goForward');
	export const reload = () => run('reload');
	export const stopLoading = () => run('stopLoading');
	export const postMessage = (data) => run('injectJavaScript', messageScript(data));
	export const injectJavaScript = (script) => run('injectJavaScript', String(script));
	export const requestFocus = () => run('requestFocus');
	export const clearCache = (includeDiskFiles = true) => run('clearCache', includeDiskFiles);
	export const clearHistory = () => run('clearHistory');

	const wrap = (handler) => (event) => handler?.({ nativeEvent: event.detail });

	async function ask(event) {
		const { key, ...request } = event.detail;
		let allow = false;
		try {
			allow = Boolean(await props.onshouldstartloadwithrequest?.(request));
		} catch (thrown) {
			console.error(thrown);
		}
		if (element) module.call('decide', elementId(element), key, allow);
	}
</script>

<view class={props.class ?? ''} style={props.style ?? ''}>
	<native-web-view
		bind:this={element}
		style="position: absolute; left: 0; top: 0; right: 0; bottom: 0;"
		{source}
		{settings}
		{listens}
		onloadstart={(event) => {
			failure = null;
			props.onloadstart?.({ nativeEvent: event.detail });
		}}
		onload={(event) => {
			isFirstLoading = false;
			props.onload?.({ nativeEvent: event.detail });
		}}
		onloadend={wrap(props.onloadend)}
		onloadprogress={wrap(props.onloadprogress)}
		onerror={(event) => {
			isFirstLoading = false;
			failure = event.detail;
			props.onerror?.({ nativeEvent: event.detail });
		}}
		onhttperror={wrap(props.onhttperror)}
		onmessage={wrap(props.onmessage)}
		onnavigationstatechange={(event) => props.onnavigationstatechange?.(event.detail)}
		onshouldstart={ask}
		onfiledownload={wrap(props.onfiledownload)}
		onopenwindow={wrap(props.onopenwindow)}
		oncontentprocessdidterminate={wrap(props.oncontentprocessdidterminate)}
		onrenderprocessgone={wrap(props.onrenderprocessgone)}
	/>
	{#if failure && props.error}
		<view style="position: absolute; left: 0; top: 0; right: 0; bottom: 0;">
			{@render props.error(failure)}
		</view>
	{:else if isFirstLoading && props.loading}
		<view style="position: absolute; left: 0; top: 0; right: 0; bottom: 0;">
			{@render props.loading()}
		</view>
	{/if}
</view>
