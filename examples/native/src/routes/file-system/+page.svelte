<script lang="ts">
	import { Directory, type DownloadPauseState, DownloadTask, File, FileHandle, Paths, type WatchEvent } from '@sveltynx/file-system';
	import * as Legacy from '@sveltynx/file-system/legacy';
	import { device } from 'sveltynx/device';
	import { sharedObjectCount } from 'sveltynx/module';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails } from '#lib/checks.ts';

	const root = new Directory(Paths.cache, 'checks ü?#%20');
	const SIZE = 3_000_000;
	const address = `/api/download?size=${SIZE}`;
	const HELLO = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
	const names = (folder: Directory) => folder.list().map(({ name, isFolder }) => name + (isFolder ? '/' : ''));
	const wantedSum = async () => (await fetch(address, { method: 'HEAD' })).headers.get('x-sha256');
	let picked = $state('Nothing picked yet');

	async function pick() {
		try {
			const { result } = await File.pickFileAsync();
			picked = result ? `${result.name} ${result.type} ${result.size}: ${(await result.text()).slice(0, 40)}` : 'canceled';
		} catch (error) {
			picked = String(error);
		}
		console.info(`CHECK NOTE picked ${picked}`);
	}

	const checks = {
		'makes folders': async () => {
			if (root.exists) root.delete();
			equal(root.exists, false);
			await fails(() => new Directory(root, 'a', 'b').create(), /./);
			new Directory(root, 'a', 'b').create({ intermediates: true });
			equal(names(root), ['a/']);
			await fails(() => root.create(), /./);
			root.create({ idempotent: true });
			equal(root.createDirectory('c').exists, true);
			equal(root.info().files?.sort(), ['a', 'c']);
			equal(root.parentDirectory.uri, Paths.cache.uri);
		},
		'writes and reads': async () => {
			const file = new File(root, 'ünï 100%.txt');
			equal([file.exists, file.size, file.info()], [false, 0, { exists: false }]);
			await fails(() => file.text(), /./);
			file.writeSync('café 🔑');
			equal([file.textSync(), await file.text(), file.size], ['café 🔑', 'café 🔑', 10]);
			await file.write('!', { append: true });
			equal(await file.text(), 'café 🔑!');
			equal(file.base64Sync(), 'Y2Fmw6kg8J+UkSE=');
			await file.write('aGVsbG8=', { encoding: 'base64' });
			equal([await file.text(), file.type, file.extension], ['hello', 'text/plain', '.txt']);
			equal(await file.digest('SHA-256'), HELLO);
			equal(file.md5, '5d41402abc4b2a76b9719d911017c592');
			equal(Math.abs(Date.now() - (file.modificationTime ?? 0)) < 60_000, true);
			const bytes = new Uint8Array([0, 1, 127, 128, 255]);
			const other = root.createFile('bytes.bin');
			await other.write(bytes);
			equal([await other.bytes(), new Uint8Array(await other.arrayBuffer())], [bytes, bytes]);
			await fails(() => other.create(), /./);
			other.create({ overwrite: true });
			equal(other.size, 0);
			await new File(root, 'it.json').write('{"a":1}');
			equal(await new File(root, 'it.json').json(), { a: 1 });
		},
		'copies, moves and deletes': async () => {
			const folder = new Directory(root, 'a');
			const file = new File(root, 'one.txt');
			file.writeSync('one');
			await file.copy(folder);
			equal(new File(folder, 'one.txt').textSync(), 'one');
			await fails(() => file.copy(folder), /./);
			await file.copy(folder, { overwrite: true });
			file.moveSync(new File(root, 'two.txt'));
			equal([file.name, file.textSync(), new File(root, 'one.txt').exists], ['two.txt', 'one', false]);
			file.rename('three.txt');
			equal([file.name, file.exists], ['three.txt', true]);
			await folder.copy(new Directory(root, 'copy'));
			equal(names(new Directory(root, 'copy')).sort(), ['b/', 'one.txt']);
			await folder.move(new Directory(root, 'c'));
			equal(folder.uri, new Directory(root, 'c', 'a').uri);
			await fails(() => folder.copySync(new Directory(folder, 'b')), /./);
			folder.delete();
			equal(folder.exists, false);
			await fails(() => folder.delete(), /./);
		},
		'reads and writes pieces': async () => {
			await fails(() => new File(root, 'pieces.bin').open(), /no file/);
			const handle = root.createFile('pieces.bin').open('wt');
			handle.writeBytesSync(new Uint8Array([1, 2, 3, 4, 5]));
			handle.offset = 1;
			await handle.writeBytes(new Uint8Array([9]));
			equal([handle.offset, handle.size], [2, 5]);
			handle.close();
			equal([handle.offset, handle.size], [null, null]);
			const reader = new File(root, 'pieces.bin').open('r');
			equal(reader.readBytesSync(3), new Uint8Array([1, 9, 3]));
			equal(await reader.readBytes(9), new Uint8Array([4, 5]));
			equal(reader.readBytesSync(9).length, 0);
			await fails(() => reader.writeBytesSync(new Uint8Array([1])), /./);
			reader.close();
			await fails(() => reader.readBytesSync(1), /closed/);
			equal([reader instanceof FileHandle, sharedObjectCount()], [true, 2]);
			handle.release();
			reader.release();
			equal(sharedObjectCount(), 0);
		},
		'watches': async () => {
			const later = (time = 400) => new Promise((resolve) => setTimeout(resolve, time));
			const folder = root.createDirectory('watched');
			const heard: string[] = [];
			const show = ({ type, target, newTarget }: WatchEvent<File | Directory>) =>
				heard.push(`${type} ${target.name}${target instanceof Directory ? '/' : ''}${newTarget ? ` ${newTarget.name}` : ''}`);
			const watching = folder.watch(show, { debounce: 50 });
			const file = folder.createFile('a.txt');
			file.writeSync('one');
			await later();
			file.writeSync('two');
			folder.createDirectory('b');
			await later();
			file.rename('c.txt');
			await later();
			file.delete();
			await later();
			const before = heard.slice();
			watching.remove();
			folder.createFile('d.txt');
			await later();
			equal([heard, sharedObjectCount()], [before, 0]);
			if (device.platform === 'ios') {
				// iOS reports changes to the folder itself.
				equal([...new Set(heard)], ['modified watched/']);
			} else {
				equal(heard, ['created a.txt', 'modified a.txt', 'created b/', 'renamed a.txt c.txt', 'deleted c.txt']);
			}

			const one: string[] = [];
			const own = new File(folder, 'd.txt');
			own.watch(({ type }) => one.push(type), { debounce: 50, events: ['modified', 'deleted'] });
			own.writeSync('x');
			await later();
			own.delete();
			await later();
			equal([one, sharedObjectCount()], [['modified', 'deleted'], 0]);
		},
		'knows the phone': () => {
			equal(Paths.availableDiskSpace > 0 && Paths.totalDiskSpace > Paths.availableDiskSpace, true);
			equal(Paths.info(Paths.document.uri), { exists: true, isDirectory: true });
			equal(Paths.info(`${Paths.cache.uri}nope`), { exists: false, isDirectory: null });
			console.info(`CHECK NOTE ${Paths.document.uri} ${Paths.bundle.uri} ${names(Paths.bundle).join(' ')}`);
		},
		'keeps out of what is not the app’s': async () => {
			await fails(() => new File('file:///system/nope.txt').writeSync('x'), /./);
			await fails(() => Paths.document.createFile('../up.txt'), /not a name/);
		},
		'downloads': async () => {
			const folder = new Directory(root, 'down');
			folder.create();
			const heard: number[] = [];
			const onProgress = ({ bytesWritten, totalBytes }: { bytesWritten: number; totalBytes: number }) => {
				equal(totalBytes, SIZE);
				heard.push(bytesWritten);
			};
			const file = await File.downloadFileAsync(address, folder, { onProgress });
			equal([file.name, file.size], ['what came.bin', SIZE]);
			equal(await file.digest('SHA-256'), await wantedSum());
			equal([heard.at(-1), heard.every((one, at) => !at || one > (heard[at - 1] ?? 0))], [SIZE, true]);
			await fails(() => File.downloadFileAsync(address, folder), /./);
			await File.downloadFileAsync(address, folder, { idempotent: true });
			await fails(() => File.downloadFileAsync(`${address}&missing`, new File(root, 'm')), /404/);
			equal([names(folder), new File(root, 'm').exists], [['what came.bin'], false]);
		},
		'stops a download': async () => {
			const stop = new AbortController();
			const file = new File(root, 'stopped.bin');
			const onProgress = () => stop.abort();
			await fails(() => File.downloadFileAsync(`${address}&slow`, file, { signal: stop.signal, onProgress }), /Abort/);
			equal([file.exists, sharedObjectCount()], [false, 0]);
			const task = File.createDownloadTask(`${address}&slow`, file, { onProgress: () => task.release() });
			await fails(() => task.downloadAsync(), /stopped/);
			equal([file.exists, sharedObjectCount()], [false, 0]);
		},
		'goes on with a download': async () => {
			const file = new File(root, 'paused.bin');
			const task = File.createDownloadTask(`${address}&slow`, file);
			const running = task.downloadAsync();
			await Promise.race([new Promise<void>((done) => task.addListener('progress', () => done())), running]);
			await task.pauseAsync();
			equal([await running, task.state, file.exists], [null, 'paused', false]);
			const saved: DownloadPauseState = JSON.parse(JSON.stringify(task.savable()));
			let first = 0;
			const next = DownloadTask.fromSavable(saved, {
				onProgress: ({ bytesWritten }) => (first ||= bytesWritten)
			});
			equal((await next.resumeAsync())?.uri, file.uri);
			equal([next.state, file.size], ['completed', SIZE]);
			equal(await file.digest('SHA-256'), await wantedSum());
			console.info(`CHECK NOTE went on, first heard ${first}`);
		},
		'uploads': async () => {
			const file = new File(root, 'paused.bin');
			const sha256 = await wantedSum();
			const heard: number[] = [];
			const options = { onProgress: ({ bytesSent }: { bytesSent: number }) => void heard.push(bytesSent) };
			const raw = JSON.parse((await file.upload('/api/upload', options)).body);
			equal([raw.size, raw.sha256, raw.type, raw.cookie], [SIZE, sha256, 'application/octet-stream', 'yes']);
			equal(heard.at(-1), SIZE);
			const { status, body, headers } = await file.upload('/api/upload', {
				httpMethod: 'PUT',
				uploadType: 1,
				fieldName: 'it',
				mimeType: 'a/b',
				parameters: { say: 'é"\n' }
			});
			equal([status, headers['content-type']], [200, 'application/json']);
			const wanted = { say: 'é"\n', it: { name: 'paused.bin', type: 'a/b', size: SIZE, sha256 } };
			equal(JSON.parse(body).fields, wanted);
		},
		'sends files with fetch': async () => {
			const { uri } = new File(root, 'paused.bin');
			const sha256 = await wantedSum();
			const form = new FormData();
			form.append('photo', { uri, name: 'ü.jpg', type: 'image/jpeg' });
			form.append('text', 'é');
			const send = async (init: RequestInit) =>
				(await fetch('/api/upload', { method: 'POST', ...init })).json();
			const sent = await send({ body: form });
			equal(sent.fields, {
				photo: { name: 'ü.jpg', type: 'image/jpeg', size: SIZE, sha256 },
				text: 'é'
			});
			if (!/^http:\/\//.test(sent.origin)) throw new Error(`origin ${sent.origin}`);
			const gone = new FormData();
			gone.append('photo', { uri: `${uri}x`, name: 'x', type: 'a/b' });
			await fails(() => send({ body: gone }), /./);
		},
		'has the old functions': async () => {
			const folder = `${Legacy.cacheDirectory}old/`;
			await Legacy.deleteAsync(folder, { idempotent: true });
			await Legacy.makeDirectoryAsync(folder);
			const uri = `${folder}a%20b.txt`;
			await Legacy.writeAsStringAsync(uri, 'hello');
			equal(await Legacy.readAsStringAsync(uri, { encoding: 'base64', position: 1, length: 3 }), 'ZWxs');
			const info = await Legacy.getInfoAsync(uri, { md5: true });
			equal(info.exists && [info.size, info.md5], [5, '5d41402abc4b2a76b9719d911017c592']);
			await Legacy.copyAsync({ from: uri, to: `${folder}c.txt` });
			equal((await Legacy.readDirectoryAsync(folder)).sort(), ['a b.txt', 'c.txt']);
			const url = new URL(address, (await fetch(address, { method: 'HEAD' })).url).href;
			const { status, mimeType } = await Legacy.downloadAsync(url, `${folder}d.bin`);
			equal([status, mimeType], [200, 'application/octet-stream']);
			const answer = await Legacy.uploadAsync(url.replace(/download.*/, 'upload'), uri);
			equal([answer.status, JSON.parse(answer.body).size], [200, 5]);
			await Legacy.deleteAsync(folder);
			equal((await Legacy.getInfoAsync(folder)).exists, false);
		},
		'cleans up': () => {
			equal(sharedObjectCount(), 0);
			root.delete();
			equal(root.exists, false);
		}
	};
</script>

<Checks title="file-system" {checks}>
	<Button ontap={pick}>Pick a file</Button>
	<Text class="text-foreground">{picked}</Text>
</Checks>
