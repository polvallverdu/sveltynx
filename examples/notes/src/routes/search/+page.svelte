<script>
	import { List, BackHandler } from '@sveltynx/kit/components';
	let items = $state.raw(Array.from({ length: 1000 }, (_, id) => ({ id, text: `Result ${id}` })));
	let open = $state(false);
</script>
<view class="page"><text class="title">Search</text>
<view class="row" style="display:flex;flex-direction:row;gap:20px"><view ontap={() => (items = items.slice(2))}><text>drop 2</text></view><view ontap={() => (items = [...items].reverse())}><text>reverse</text></view><view ontap={() => (items = items.map((i, n) => n === 3 ? {...i, text: i.text + '!'} : i))}><text>edit</text></view><view ontap={() => open = true}><text>dialog</text></view></view>
<List class="list" {items} onend={() => console.log('[end]')}>
	{#snippet header()}<text class="title">Header</text>{/snippet}
	{#snippet row(item, i)}<a class="row" href="/search/{item.id}"><text>{item.text} at {i}</text></a>{/snippet}
</List></view>
{#if open}
<BackHandler onback={() => (open = false)} />
<view class="dim" ontap={() => open = false}><view class="box"><text>Dialog</text></view></view>
{/if}
<style>.page { height: 100%; padding: calc(var(--safe-top) + 16px) 16px 0; display:flex; flex-direction: column } .title { font-size: 28px; font-weight: bold; } .page :global(.list) { flex: 1; height: 0 } .row { padding: 14px 0 }
.dim { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center } .box { background-color: white; padding: 60px }</style>
