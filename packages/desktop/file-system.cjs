const { createHash, randomUUID } = require("node:crypto");
const { createReadStream } = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");
const { fileURLToPath, pathToFileURL } = require("node:url");

function failure(code, message) {
	return Object.assign(new Error(message), { nativeCode: code });
}

function contains(parent, child) {
	const relative = path.relative(parent, child);
	return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

async function stat(file) {
	try {
		return await fs.lstat(file);
	} catch (error) {
		if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
		throw error;
	}
}

function createFileSystem(window, controls, { bundle, dataDirectory }) {
	const app = dataDirectory ?? path.resolve(path.dirname(bundle), "../desktop");
	const locations = {
		document: path.join(app, "documents"),
		cache: path.join(app, "cache"),
		bundle: path.dirname(bundle),
	};
	const folders = Object.fromEntries(
		Object.entries(locations).map(([name, dir]) => [name, pathToFileURL(dir + path.sep).href]),
	);
	let preparing;
	let picking = false;
	let mutation = Promise.resolve();

	function serialize(operation) {
		return (...args) => {
			const next = mutation.then(() => operation(...args));
			mutation = next.catch(() => {});
			return next;
		};
	}

	function prepare() {
		preparing ??= Promise.all(
			[locations.document, locations.cache].map((dir) => fs.mkdir(dir, { recursive: true })),
		).catch((error) => {
			preparing = undefined;
			throw error;
		});
		return preparing;
	}

	async function address(uri, writable = false) {
		let file;
		const isAsset = typeof uri === "string" && uri.startsWith("asset:///");
		try {
			file = path.resolve(fileURLToPath(isAsset ? new URL(uri.slice(9), folders.bundle) : uri));
		} catch {
			throw failure("ERR_INVALID_ARGUMENT", "Expected a local file URL");
		}
		const root = Object.values(locations).find((dir) => contains(dir, file));
		if (
			!root ||
			(isAsset && root !== locations.bundle) ||
			(writable && (root === locations.bundle || file === root))
		) {
			throw failure("ERR_UNAVAILABLE", "The file is outside the app's accessible folders");
		}

		await prepare();
		const components = path.relative(root, file).split(path.sep);
		let current = root;
		for (const component of ["", ...components.filter(Boolean)]) {
			current = path.join(current, component);
			const entry = await stat(current);
			if (!entry) break;
			if (entry.isSymbolicLink() || (!entry.isFile() && !entry.isDirectory())) {
				throw failure("ERR_UNAVAILABLE", "Symbolic links and special files are unavailable");
			}
		}
		return file;
	}

	async function needFile(file) {
		const entry = await stat(file);
		if (!entry) throw failure("ERR_FILE_NOT_FOUND", "The file does not exist");
		if (!entry.isFile()) throw failure("ERR_INVALID_TYPE_FILE", "Expected a file");
	}

	async function entries(dir) {
		return (await fs.readdir(dir, { withFileTypes: true }))
			.filter((entry) => entry.isDirectory() || entry.isFile())
			.sort((a, b) => (a.name > b.name) - (a.name < b.name));
	}

	async function directorySize(dir) {
		let size = 0;
		for (const entry of await entries(dir)) {
			const file = path.join(dir, entry.name);
			size += entry.isDirectory() ? await directorySize(file) : ((await stat(file))?.size ?? 0);
		}
		return size;
	}

	async function info(uri, deep) {
		const file = await address(uri);
		const entry = await stat(file);
		const isDirectory = entry?.isDirectory() ?? false;
		return {
			exists: entry !== null,
			isDirectory,
			size: isDirectory ? (deep ? await directorySize(file) : null) : (entry?.size ?? null),
			modificationTime: entry ? Math.round(entry.mtimeMs) : null,
			creationTime: entry ? Math.round(entry.birthtimeMs) : null,
			type:
				!isDirectory && controls?.fileMimeType
					? controls.fileMimeType(path.extname(file).slice(1))
					: null,
			name: null,
		};
	}

	async function list(uri) {
		const dir = await address(uri);
		const entry = await stat(dir);
		if (!entry) throw failure("ERR_FILE_NOT_FOUND", "The folder does not exist");
		if (!entry.isDirectory()) throw failure("ERR_INVALID_TYPE_FOLDER", "Expected a folder");
		return (await entries(dir)).map((item) => ({
			name: item.name,
			isDirectory: item.isDirectory(),
		}));
	}

	async function create(uri, options = {}, isDirectory) {
		const target = await address(uri, true);
		const old = await stat(target);
		if (isDirectory && old?.isDirectory() && options.idempotent) return;
		if (old && !options.overwrite)
			throw failure("ERR_UNABLE_TO_CREATE", "The target already exists");
		if (!isDirectory && old?.isDirectory())
			throw failure("ERR_INVALID_TYPE_FILE", "The target is a folder");
		const parent = path.dirname(target);
		if (options.intermediates) await fs.mkdir(parent, { recursive: true });
		else if (!(await stat(parent))?.isDirectory())
			throw failure("ERR_UNABLE_TO_CREATE", "The parent folder does not exist");
		if (isDirectory) {
			if (old) await fs.rm(target, { recursive: true });
			await fs.mkdir(target);
		} else {
			await fs.writeFile(target, "", { flag: options.overwrite ? "w" : "wx" });
		}
	}

	async function remove(uri) {
		const target = await address(uri, true);
		if (!(await stat(target))) throw failure("ERR_UNABLE_TO_DELETE", "The target does not exist");
		await fs.rm(target, { recursive: true });
	}

	async function relocate(from, to, overwrite, move) {
		const source = await address(from, move);
		const target = await address(to, true);
		if (!(await stat(source))) throw failure("ERR_FILE_NOT_FOUND", "The source does not exist");
		if (source === target && (move || overwrite)) return;
		if (source !== target && contains(source, target))
			throw failure("ERR_SOURCE_CONTAINS_DESTINATION", "The destination is inside the source");
		if (source !== target && contains(target, source))
			throw failure("ERR_DESTINATION_CONTAINS_SOURCE", "The source is inside the destination");
		const existing = await stat(target);
		if (existing && !overwrite)
			throw failure("ERR_DESTINATION_ALREADY_EXISTS", "The destination already exists");
		const parent = path.dirname(target);
		if (!(await stat(parent))?.isDirectory())
			throw failure("ERR_DESTINATION_DOES_NOT_EXIST", "The destination folder does not exist");
		if (move && !existing) {
			try {
				await fs.rename(source, target);
				return;
			} catch (error) {
				if (error.code !== "EXDEV") throw error;
			}
		}
		const staging = await fs.mkdtemp(path.join(parent, ".sveltynx-"));
		const fresh = path.join(staging, "fresh");
		const previous = path.join(staging, "previous");
		let backedUp = false;
		try {
			await fs.cp(source, fresh, {
				recursive: true,
				async filter(file) {
					const entry = await stat(file);
					if (!entry?.isFile() && !entry?.isDirectory())
						throw failure("ERR_UNAVAILABLE", "Cannot copy symbolic links or special files");
					return true;
				},
			});
			if (existing) {
				await fs.rename(target, previous);
				backedUp = true;
			}
			try {
				await fs.rename(fresh, target);
			} catch (error) {
				if (backedUp) {
					await fs.rename(previous, target);
					backedUp = false;
				}
				throw error;
			}
			backedUp = false;
			if (move) await fs.rm(source, { recursive: true });
		} finally {
			if (!backedUp) await fs.rm(staging, { recursive: true, force: true });
		}
	}

	async function read(uri, encoding, position = 0, length) {
		const file = await address(uri);
		await needFile(file);
		position ??= 0;
		if (
			!Number.isSafeInteger(position) ||
			position < 0 ||
			(length != null &&
				(!Number.isSafeInteger(length) || length < 0 || !Number.isSafeInteger(position + length)))
		) {
			throw failure("ERR_INVALID_ARGUMENT", "Expected a nonnegative byte position and length");
		}
		let data;
		if (length === 0) {
			data = Buffer.alloc(0);
		} else if (position === 0 && length == null) {
			data = await fs.readFile(file);
		} else {
			const parts = [];
			const end = length == null ? undefined : position + length - 1;
			for await (const part of createReadStream(file, { start: position, end })) parts.push(part);
			data = Buffer.concat(parts);
		}
		return encoding === "bytes" ? data : data.toString(encoding);
	}

	async function write(uri, input, encoding, append) {
		const file = await address(uri, true);
		if ((await stat(file))?.isDirectory())
			throw failure("ERR_INVALID_TYPE_FILE", "The target is a folder");
		if (!(await stat(path.dirname(file)))?.isDirectory())
			throw failure("ERR_UNABLE_TO_WRITE", "The parent folder does not exist");
		const bytes =
			typeof input?.$bytes === "string"
				? Buffer.from(input.$bytes, "base64")
				: Buffer.from(Array.isArray(input?.$text) ? input.$text.join("\0") : input, encoding);
		await fs.writeFile(file, bytes, { flag: append ? "a" : "w" });
	}

	async function digest(uri, algorithm) {
		const file = await address(uri);
		await needFile(file);
		if (!["MD5", "SHA-1", "SHA-256", "SHA-384", "SHA-512"].includes(algorithm)) {
			throw failure("ERR_INVALID_ARGUMENT", "Unsupported digest");
		}
		const hash = createHash(algorithm.replace("-", ""));
		for await (const part of createReadStream(file)) hash.update(part);
		return hash.digest("hex");
	}

	async function createCacheFolder(prefix) {
		const uri = pathToFileURL(path.join(locations.cache, `${prefix}-${randomUUID()}`));
		const folder = await address(uri.href, true);
		await fs.mkdir(folder);
		return { folder, dispose: () => fs.rm(folder, { recursive: true, force: true }) };
	}

	async function pick(options) {
		if (picking) return { files: [], dispose() {} };
		picking = true;
		try {
			await prepare();
			const paths = await new Promise((resolve, reject) => {
				controls.pickFiles(
					window.getNativeWindowHandle(),
					JSON.stringify(options),
					(error, value) => {
						if (error) reject(new Error(error));
						else resolve(JSON.parse(value).paths);
					},
				);
			});
			if (!paths.length) return { files: [], dispose() {} };
			const { folder, dispose } = await createCacheFolder("picked");
			try {
				const copied = [];
				for (const file of paths) {
					await needFile(file);
					const target = path.join(folder, String(copied.length));
					await fs.mkdir(target);
					const output = path.join(target, path.basename(file));
					await fs.copyFile(file, output);
					copied.push(pathToFileURL(output).href);
				}
				return { files: copied, dispose };
			} catch (error) {
				await dispose();
				throw error;
			}
		} finally {
			picking = false;
		}
	}

	const methods = new Map([
		[
			"space",
			async () => {
				await prepare();
				const { bavail, blocks, bsize } = await fs.statfs(locations.document);
				return { available: bavail * bsize, total: blocks * bsize };
			},
		],
		["stat", info],
		["list", list],
		["createFile", serialize((uri, options) => create(uri, options, false))],
		["createDirectory", serialize((uri, options) => create(uri, options, true))],
		["delete", serialize(remove)],
		["copy", serialize((from, to, overwrite) => relocate(from, to, overwrite, false))],
		["move", serialize((from, to, overwrite) => relocate(from, to, overwrite, true))],
		["read", read],
		["write", serialize(write)],
		["digest", digest],
		[
			"contentUri",
			() => {
				throw failure("ERR_UNAVAILABLE", "Only Android uses content URIs");
			},
		],
	]);
	if (controls?.pickFiles) methods.set("pick", async (options) => (await pick(options)).files);
	return {
		constants: { folders },
		methods,
		pick,
		createCacheFolder,
		async readableFile(uri) {
			const file = await address(uri);
			await needFile(file);
			return file;
		},
		close() {},
	};
}

module.exports = { createFileSystem };
