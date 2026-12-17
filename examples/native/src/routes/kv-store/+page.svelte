<script lang="ts">
	import AsyncStorage, { SQLiteStorage } from '@sveltynx/sqlite/kv-store';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const checks = {
		// A browser loads SQLite first, and only then can a function wait for it.
		'has nothing of a wrong key': async () => equal(await AsyncStorage.getItem('never set'), null),
		'starts from two sides at once': async () => {
			const storage = new SQLiteStorage('check-kv');
			const later = storage.setItemAsync('later', '1');
			storage.setItemSync('now', '2');
			await later;
			equal([storage.getItemSync('later'), await storage.getItemAsync('now')], ['1', '2']);
			storage.clearSync();
			await storage.closeAsync();
		},
		'keeps a value': async () => {
			await AsyncStorage.clear();
			equal(await AsyncStorage.getItem('a'), null);
			await AsyncStorage.setItem('a', 'café 🔑');
			equal(AsyncStorage.getItemSync('a'), 'café 🔑');
			AsyncStorage.setItemSync('a', (old) => `${old}!`);
			await AsyncStorage.setItemAsync('a', (old) => `${old}?`);
			equal(await AsyncStorage.getItemAsync('a'), 'café 🔑!?');
			equal([await AsyncStorage.removeItemAsync('a'), AsyncStorage.removeItemSync('a')], [true, false]);
		},
		'has many at once': async () => {
			await AsyncStorage.multiSet([['x', '{"a":1,"l":[1],"o":{"p":1}}'], ['y', '2']]);
			await AsyncStorage.mergeItem('x', '{"b":2,"l":[2],"o":{"q":null}}');
			await AsyncStorage.multiMerge([['x', '{"c":3}'], ['z', '3']]);
			equal(await AsyncStorage.multiGet(['x', 'z', 'no']), [
				['x', '{"a":1,"l":[1,2],"o":{"p":1,"q":null},"b":2,"c":3}'],
				['z', '3'],
				['no', null]
			]);
			equal(await AsyncStorage.getLengthAsync(), 3);
			equal([AsyncStorage.getKeyByIndexSync(0), await AsyncStorage.getKeyByIndexAsync(9)], ['x', null]);
			await AsyncStorage.multiRemove(['x', 'y']);
			equal(await AsyncStorage.getAllKeys(), ['z']);
		},
		'stores all or none': async () => {
			const pairs = [['one', '1'], ['two', 2 as never]] as [string, string][];
			await fails(() => AsyncStorage.multiSet(pairs), /not supported/);
			equal(await AsyncStorage.getItem('one'), null);
			await fails(() => AsyncStorage.getItem(3 as never), /Use string/);
		},
		'has localStorage': () => {
			localStorage.setItem('check-sqlite', '1');
			equal(localStorage.getItem('check-sqlite'), '1');
			localStorage.removeItem('check-sqlite');
		}
	};
</script>

<Checks title="kv-store" {checks} />
