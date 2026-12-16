<script>import { theme, device } from 'sveltynx/device';</script>
<view class="page"><text class="title">Settings {theme.choice} {theme.current}</text>
{#each ['system', 'light', 'dark'] as choice}<button class="row" ontap={() => (theme.choice = choice)}><text>{choice}</text></button>{/each}
<input class="input" placeholder="type" />
</view>
<style>.page { padding: calc(var(--safe-top) + 16px) 16px 0; } .title { font-size: 28px; font-weight: bold; } .row { padding: 14px 0 } .input { height: 48px; border: 1px solid #888 }</style>
