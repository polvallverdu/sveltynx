import { native } from "#native";

/** The changes a session saw, as SQLite writes them. */
export type Changeset = Uint8Array;

/** Records what changes in a database, to apply it to another: https://www.sqlite.org/sessionintro.html */
export class SQLiteSession {
	constructor(
		private readonly nativeDatabase: number,
		private readonly nativeSession: number,
	) {}

	/** Records a table, or all of them with `null`. Only tables with a primary key are recorded. */
	attachAsync(table: string | null): Promise<void> {
		return native.callAsync("attach", this.nativeDatabase, this.nativeSession, table);
	}

	/** Stops the recording, or goes on with it. */
	enableAsync(enabled: boolean): Promise<void> {
		return native.callAsync("enable", this.nativeDatabase, this.nativeSession, enabled);
	}

	closeAsync(): Promise<void> {
		return native.callAsync("closeSession", this.nativeDatabase, this.nativeSession);
	}

	/** What changed since the session began. */
	createChangesetAsync(): Promise<Changeset> {
		return native.callAsync("changeset", this.nativeDatabase, this.nativeSession);
	}

	/** What takes the changes back. */
	createInvertedChangesetAsync(): Promise<Changeset> {
		return native.callAsync("invertedChangeset", this.nativeDatabase, this.nativeSession);
	}

	/** Makes the changes in this database. They win over what the rows have. */
	applyChangesetAsync(changeset: Changeset): Promise<void> {
		return native.callAsync("apply", this.nativeDatabase, changeset);
	}

	invertChangesetAsync(changeset: Changeset): Promise<Changeset> {
		return native.callAsync("invert", this.nativeDatabase, changeset);
	}

	attachSync(table: string | null): void {
		native.call("attach", this.nativeDatabase, this.nativeSession, table);
	}

	enableSync(enabled: boolean): void {
		native.call("enable", this.nativeDatabase, this.nativeSession, enabled);
	}

	closeSync(): void {
		native.call("closeSession", this.nativeDatabase, this.nativeSession);
	}

	createChangesetSync(): Changeset {
		return native.call("changeset", this.nativeDatabase, this.nativeSession);
	}

	createInvertedChangesetSync(): Changeset {
		return native.call("invertedChangeset", this.nativeDatabase, this.nativeSession);
	}

	applyChangesetSync(changeset: Changeset): void {
		native.call("apply", this.nativeDatabase, changeset);
	}

	invertChangesetSync(changeset: Changeset): Changeset {
		return native.call("invert", this.nativeDatabase, changeset);
	}
}
