<script>
	import { screenPage } from './state.js';

	const page = screenPage();
	const again = () => location.reload();
</script>

<view class="page">
	<text class="status">{page.status}</text>
	<text class="message">{page.error?.message}</text>
	<view class="again" role="button" ontap={again}><text class="label">Try again</text></view>
</view>

<style>
	.page {
		width: 100%;
		height: 100%;
		align-items: center;
		justify-content: center;
		display: flex;
		flex-direction: column;
	}
	.status {
		font-size: 40px;
		font-weight: bold;
		color: #808080;
	}
	.message {
		margin: 8px 24px 24px;
		font-size: 16px;
		text-align: center;
		color: #808080;
	}
	.again {
		padding: 12px 20px;
		border-radius: 8px;
		border: 1px solid #808080;
	}
	.label {
		font-size: 16px;
		color: #808080;
	}
</style>
