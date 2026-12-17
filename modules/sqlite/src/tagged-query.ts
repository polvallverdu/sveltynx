import type { SQLiteDatabase } from "./database.js";
import type { SQLiteBindParams, SQLiteRunResult } from "./rows.js";

type SQLiteTaggedQueryResult<T> = [unknown] extends [T] ? unknown[] | SQLiteRunResult : T[];

/** Whether a query gives rows, from its words outside of quotes. */
export function canReturnRows(query: string): boolean {
	const words = query.replace(/'(?:[^']|'')*'/g, "''").replace(/"(?:[^"]|"")*"/g, '""');
	if (/\bRETURNING\b/i.test(words)) return true;
	if (/\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/i.test(words)) return false;
	return /\b(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(words);
}

/**
 * A query of `` db.sql`…` ``. With `await` it gives the rows, or a `SQLiteRunResult` if the query has
 * none.
 */
export class SQLiteTaggedQuery<T = unknown> implements PromiseLike<SQLiteTaggedQueryResult<T>> {
	private readonly source: string;
	private readonly params: SQLiteBindParams;

	constructor(
		private readonly database: SQLiteDatabase,
		strings: TemplateStringsArray,
		values: unknown[],
	) {
		this.source = strings.join("?");
		this.params = values as SQLiteBindParams;
	}

	// biome-ignore lint/suspicious/noThenProperty: `await` runs the query.
	then<Result1 = SQLiteTaggedQueryResult<T>, Result2 = never>(
		onfulfilled?: ((value: SQLiteTaggedQueryResult<T>) => Result1 | PromiseLike<Result1>) | null,
		onrejected?: ((reason: unknown) => Result2 | PromiseLike<Result2>) | null,
	): PromiseLike<Result1 | Result2> {
		const { database, source, params } = this;
		const result: Promise<unknown> = canReturnRows(source)
			? database.getAllAsync<T>(source, params)
			: database.runAsync(source, params);
		return (result as Promise<SQLiteTaggedQueryResult<T>>).then(onfulfilled, onrejected);
	}

	/** Each row as a list of values. */
	// biome-ignore lint/suspicious/noExplicitAny: as in Expo.
	async values(): Promise<any[][]> {
		const statement = await this.database.prepareAsync(this.source);
		try {
			return await (await statement.executeForRawResultAsync(this.params)).getAllAsync();
		} finally {
			await statement.finalizeAsync();
		}
	}

	async first(): Promise<T | null> {
		return this.database.getFirstAsync<T>(this.source, this.params);
	}

	each(): AsyncIterableIterator<T> {
		return this.database.getEachAsync<T>(this.source, this.params);
	}

	allSync(): SQLiteTaggedQueryResult<T> {
		const { database, source, params } = this;
		const result: unknown = canReturnRows(source)
			? database.getAllSync<T>(source, params)
			: database.runSync(source, params);
		return result as SQLiteTaggedQueryResult<T>;
	}

	// biome-ignore lint/suspicious/noExplicitAny: as in Expo.
	valuesSync(): any[][] {
		const statement = this.database.prepareSync(this.source);
		try {
			return statement.executeForRawResultSync(this.params).getAllSync();
		} finally {
			statement.finalizeSync();
		}
	}

	firstSync(): T | null {
		return this.database.getFirstSync<T>(this.source, this.params);
	}

	eachSync(): IterableIterator<T> {
		return this.database.getEachSync<T>(this.source, this.params);
	}
}
