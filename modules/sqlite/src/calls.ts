/** The calls that read and write no file. The others wait for this tab's turn. */
const FREE = new Set([
	"close",
	"inTransaction",
	"loadExtension",
	"reset",
	"finalize",
	"closeSession",
	"enable",
	"invert",
]);

/** Whether a call reads or writes files, given which databases are in one. */
export function usesFiles(method: string, args: unknown[], isFile: (id: unknown) => boolean) {
	const [first] = args;
	if (method === "open") return first !== ":memory:";
	if (method === "delete") return true;
	if (method === "backup" && isFile(args[2])) return true;
	return isFile(first) && !FREE.has(method);
}
