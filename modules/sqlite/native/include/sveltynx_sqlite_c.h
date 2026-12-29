#ifndef SVELTYNX_SQLITE_C_H
#define SVELTYNX_SQLITE_C_H

#include <stdint.h>

/*
 * SQLite, with only what the Kotlin and the Swift side call. SQLite's own functions stay private to
 * `sveltynx_sqlite.c`, so they cannot meet another SQLite in the app.
 *
 * Most functions give 0, or SQLite's code when they fail, and then `sq_error` has the message. The
 * caller lets one thread at a time use a database. `sq_interrupt` is the exception.
 */

typedef struct sq_database sq_database;
typedef struct sq_statement sq_statement;
typedef struct sq_session sq_session;

/* Bytes that the caller gives to `sq_free`. */
typedef struct {
	char *bytes;
	int64_t length;
} sq_buffer;

void sq_free(void *bytes);

/* Not SQLite's: a key for a build without `SVELTYNX_SQLCIPHER`, and one that does not open the file. */
#define SQ_NO_ENCRYPTION (-1)
#define SQ_WRONG_KEY (-2)

/* With `data`, the database starts as a copy of it. With `key`, the file is encrypted, as SQLCipher 4
 * does it. `*database` is closed by the caller even if this fails, as it has the message. */
int sq_open(const char *path, const char *key, const void *data, int64_t size, sq_database **database);
/*
 * Encrypts a file that is not, or that has `old_key`, which can be null. The file stays as it was until a
 * copy with the key takes its place, also if the app ends in the middle. `changed` is 0 if the file has
 * the key already, or if there is none. `*database` is only for `sq_error`, and the caller closes it.
 */
int sq_encrypt(const char *path, const char *key, const char *old_key, int *changed, sq_database **database);
/* Fails if statements are open, and the database is then too. The caller has to know which are its own:
 * `sqlite3_next_stmt` also gives those of FTS5, which frees them itself. */
int sq_close(sq_database *database);
const char *sq_error(sq_database *database);
void sq_interrupt(sq_database *database);
int sq_in_transaction(sq_database *database);
int sq_exec(sq_database *database, const char *sql);
int sq_load_extension(sq_database *database, const char *path, const char *entry);
int sq_serialize(sq_database *database, const char *name, sq_buffer *out);
int sq_backup(sq_database *to, const char *to_name, sq_database *from, const char *from_name);

/* Collects the rows that change. */
void sq_watch(sq_database *database);
/* What changed since the last time, as JSON: `[name, path]` of a database, and then
 * `[table, row id, "insert"]` for each of its rows. It is empty if nothing did. */
void sq_changes(sq_database *database, sq_buffer *out);

int sq_prepare(sq_database *database, const char *sql, int length, sq_statement **statement);
int sq_finalize(sq_database *database, sq_statement *statement);
int sq_reset(sq_database *database, sq_statement *statement);
/* Takes the statement back to its start, without parameters. */
void sq_clear(sq_statement *statement);
/* The place of a named parameter, from 1, or 0 without one. */
int sq_parameter(sq_statement *statement, const char *name);
void sq_bind_null(sq_statement *statement, int at);
void sq_bind_integer(sq_statement *statement, int at, int64_t value);
void sq_bind_real(sq_statement *statement, int at, double value);
void sq_bind_text(sq_statement *statement, int at, const char *text, int length);
void sq_bind_blob(sq_statement *statement, int at, const void *bytes, int length);
/*
 * Steps until it has `limit` rows, or all of them if it is below 0. With 0 it does not step, and the
 * names are what is of use. Gives JSON:
 * `{ names, rows, blobs, texts, changes, lastInsertRowId }`. A row is a list of values, or an object with
 * `objects`. A blob is in base64, and `blobs` has the row and the column of each. So is a text
 * with a zero in it, and `texts` has those.
 */
int sq_fetch(sq_database *database, sq_statement *statement, int limit, int objects, sq_buffer *out);

int sq_session_create(sq_database *database, const char *name, sq_session **session);
void sq_session_delete(sq_session *session);
int sq_session_attach(sq_database *database, sq_session *session, const char *table);
void sq_session_enable(sq_session *session, int enabled);
int sq_session_changeset(sq_database *database, sq_session *session, sq_buffer *out);
int sq_changeset_invert(sq_database *database, const void *changeset, int length, sq_buffer *out);
int sq_changeset_apply(sq_database *database, const void *changeset, int length);

#endif
