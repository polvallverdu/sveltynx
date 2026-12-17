/* The options of expo-sqlite, so that the same SQL works. */
#define SQLITE_ENABLE_API_ARMOR 1
#define SQLITE_ENABLE_BYTECODE_VTAB 1
#define SQLITE_ENABLE_FTS3_PARENTHESIS 1
#define SQLITE_ENABLE_FTS4 1
#define SQLITE_ENABLE_FTS5 1
#define SQLITE_ENABLE_LOCKING_STYLE 0
#define SQLITE_ENABLE_MATH_FUNCTIONS 1
#define SQLITE_ENABLE_PREUPDATE_HOOK 1
#define SQLITE_ENABLE_SESSION 1
#define SQLITE_TEMP_STORE 2
#define HAVE_USLEEP 1

#ifdef __APPLE__
/* SQLite only asks if the file is on an MS-DOS disk, where an app's files never are. Apple wants a
   reason from every app that has this call, and has none that fits. */
#include <sys/mount.h>
#define fstatfs(file, info) ((info)->f_fstypename[0] = 0, 0)
#endif

#define SQLITE_API static
#define SQLITE_EXTERN
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Weverything"
/* SQLite's `sqlite3.c`, as it comes. It has this name so that nothing compiles it on its own. */
#include "sqlite3.c.h"
#pragma clang diagnostic pop

#include "sveltynx_sqlite_c.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Text that grows. */
typedef struct {
	char *bytes;
	size_t length;
	size_t size;
	int failed;
} Text;

struct sq_database {
	sqlite3 *handle;
	char *error;
	Text changes;
	/* The database of the last row in `changes`. */
	char changed[64];
};

static sqlite3_stmt *stmt(sq_statement *statement) { return (sqlite3_stmt *)statement; }

void sq_free(void *bytes) { free(bytes); }

/* Room for `more` bytes. */
static char *grow(Text *text, size_t more) {
	if (text->failed) return NULL;
	if (text->length + more > text->size) {
		size_t size = text->size ? text->size : 256;
		while (size < text->length + more) size *= 2;
		char *bytes = realloc(text->bytes, size);
		if (!bytes) {
			text->failed = 1;
			return NULL;
		}
		text->bytes = bytes;
		text->size = size;
	}
	return text->bytes + text->length;
}

static void add(Text *text, const char *bytes, size_t length) {
	char *to = grow(text, length);
	if (!to) return;
	memcpy(to, bytes, length);
	text->length += length;
}

#define ADD(text, literal) add(text, literal, sizeof(literal) - 1)

static void add_string(Text *text, const unsigned char *bytes, int length) {
	static const char hex[] = "0123456789abcdef";
	/* The longest a character gets is \u0000. */
	char *to = grow(text, (size_t)length * 6 + 2);
	if (!to) return;
	char *start = to;
	*to++ = '"';
	for (int at = 0; at < length; at++) {
		unsigned char c = bytes[at];
		if (c >= 0x20 && c != '"' && c != '\\') {
			*to++ = (char)c;
			continue;
		}
		*to++ = '\\';
		switch (c) {
		case '"':
		case '\\': *to++ = (char)c; break;
		case '\n': *to++ = 'n'; break;
		case '\r': *to++ = 'r'; break;
		case '\t': *to++ = 't'; break;
		default:
			memcpy(to, "u00", 3);
			to[3] = hex[c >> 4];
			to[4] = hex[c & 15];
			to += 5;
		}
	}
	*to++ = '"';
	text->length += (size_t)(to - start);
}

static void add_chars(Text *text, const char *chars) {
	if (!chars) chars = "";
	add_string(text, (const unsigned char *)chars, (int)strlen(chars));
}

static void add_integer(Text *text, int64_t value) {
	char digits[24];
	int at = sizeof digits;
	uint64_t rest = value < 0 ? 0 - (uint64_t)value : (uint64_t)value;
	do digits[--at] = (char)('0' + rest % 10);
	while (rest /= 10);
	if (value < 0) digits[--at] = '-';
	add(text, digits + at, sizeof digits - (size_t)at);
}

static void add_real(Text *text, double value) {
	if (isinf(value)) {
		/* JSON has no infinity, and this is read as one. */
		if (value < 0) ADD(text, "-1e999");
		else ADD(text, "1e999");
	} else if (value == 0 && signbit(value)) {
		ADD(text, "-0");
	} else if (fabs(value) < 1e15 && value == (double)(int64_t)value) {
		add_integer(text, (int64_t)value);
	} else {
		char digits[32];
		add(text, digits, (size_t)snprintf(digits, sizeof digits, "%.17g", value));
	}
}

static void add_blob(Text *text, const unsigned char *bytes, int length) {
	static const char letters[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
	char *to = grow(text, ((size_t)length + 2) / 3 * 4 + 2);
	if (!to) return;
	char *start = to;
	*to++ = '"';
	for (int at = 0; at < length; at += 3) {
		int left = length - at;
		unsigned all = (unsigned)bytes[at] << 16;
		if (left > 1) all |= (unsigned)bytes[at + 1] << 8;
		if (left > 2) all |= bytes[at + 2];
		*to++ = letters[all >> 18];
		*to++ = letters[(all >> 12) & 63];
		*to++ = left > 1 ? letters[(all >> 6) & 63] : '=';
		*to++ = left > 2 ? letters[all & 63] : '=';
	}
	*to++ = '"';
	text->length += (size_t)(to - start);
}

static void give(Text *text, sq_buffer *out) {
	out->bytes = text->bytes;
	out->length = (int64_t)text->length;
}

/* Keeps the message, and gives the code back. */
static int fail(sq_database *database, int code, const char *message) {
	sqlite3_free(database->error);
	database->error = message
		? sqlite3_mprintf("%s", message)
		: sqlite3_mprintf("Error code %d: %s", code,
			  code == SQLITE_NOMEM || code == SQLITE_MISUSE ? sqlite3_errstr(code)
								 : sqlite3_errmsg(database->handle));
	return code;
}

static int check(sq_database *database, int code) {
	return code == SQLITE_OK ? code : fail(database, code, NULL);
}

const char *sq_error(sq_database *database) {
	return database && database->error ? database->error : "SQLite has no memory left";
}

int sq_open(const char *path, const void *data, int64_t size, sq_database **out) {
	sq_database *database = *out = calloc(1, sizeof *database);
	if (!database) return SQLITE_NOMEM;
	int code = check(database, sqlite3_open(path, &database->handle));
	if (code != SQLITE_OK || !data) return code;
	unsigned char *copy = sqlite3_malloc64((sqlite3_uint64)(size ? size : 1));
	if (!copy) return fail(database, SQLITE_NOMEM, NULL);
	memcpy(copy, data, (size_t)size);
	return check(database, sqlite3_deserialize(database->handle, "main", copy, size, size,
				       SQLITE_DESERIALIZE_RESIZEABLE | SQLITE_DESERIALIZE_FREEONCLOSE));
}

int sq_close(sq_database *database) {
	if (!database) return SQLITE_OK;
	int code = check(database, sqlite3_close(database->handle));
	if (code != SQLITE_OK) return code;
	sqlite3_free(database->error);
	free(database->changes.bytes);
	free(database);
	return SQLITE_OK;
}

void sq_interrupt(sq_database *database) { sqlite3_interrupt(database->handle); }

int sq_in_transaction(sq_database *database) { return !sqlite3_get_autocommit(database->handle); }

int sq_exec(sq_database *database, const char *sql) {
	char *message = NULL;
	int code = sqlite3_exec(database->handle, sql, NULL, NULL, &message);
	if (code != SQLITE_OK) fail(database, code, message);
	sqlite3_free(message);
	return code;
}

int sq_load_extension(sq_database *database, const char *path, const char *entry) {
	char *message = NULL;
	sqlite3_enable_load_extension(database->handle, 1);
	int code = sqlite3_load_extension(database->handle, path, entry, &message);
	sqlite3_enable_load_extension(database->handle, 0);
	if (code != SQLITE_OK) fail(database, code, message);
	sqlite3_free(message);
	return code;
}

/* SQLite's own memory, as memory that `sq_free` takes. */
static int take(sq_database *database, void *bytes, int64_t length, sq_buffer *out) {
	out->length = length;
	out->bytes = malloc(length ? (size_t)length : 1);
	if (out->bytes && length) memcpy(out->bytes, bytes, (size_t)length);
	sqlite3_free(bytes);
	return out->bytes ? SQLITE_OK : fail(database, SQLITE_NOMEM, NULL);
}

int sq_serialize(sq_database *database, const char *name, sq_buffer *out) {
	sqlite3_int64 size = 0;
	unsigned char *bytes = sqlite3_serialize(database->handle, name, &size, 0);
	if (!bytes && size) return fail(database, SQLITE_ERROR, size < 0 ? "There is no database with this name" : NULL);
	return take(database, bytes, size, out);
}

int sq_backup(sq_database *to, const char *to_name, sq_database *from, const char *from_name) {
	sqlite3_backup *backup = sqlite3_backup_init(to->handle, to_name, from->handle, from_name);
	if (!backup) return fail(to, sqlite3_errcode(to->handle), NULL);
	sqlite3_backup_step(backup, -1);
	return check(to, sqlite3_backup_finish(backup));
}

static void changed(void *data, int action, const char *name, const char *table, sqlite3_int64 row) {
	sq_database *database = data;
	Text *text = &database->changes;
	if (!text->length || strncmp(database->changed, name, sizeof database->changed - 1) != 0) {
		snprintf(database->changed, sizeof database->changed, "%s", name);
		if (text->length) ADD(text, ",[");
		else ADD(text, "[[");
		add_chars(text, name);
		ADD(text, ",");
		add_chars(text, sqlite3_db_filename(database->handle, name));
		ADD(text, "]");
	}
	ADD(text, ",[");
	add_chars(text, table);
	ADD(text, ",");
	add_integer(text, row);
	if (action == SQLITE_INSERT) ADD(text, ",\"insert\"]");
	else if (action == SQLITE_DELETE) ADD(text, ",\"delete\"]");
	else ADD(text, ",\"update\"]");
}

void sq_watch(sq_database *database) { sqlite3_update_hook(database->handle, changed, database); }

void sq_changes(sq_database *database, sq_buffer *out) {
	memset(out, 0, sizeof *out);
	Text *text = &database->changes;
	if (text->length) ADD(text, "]");
	if (text->failed) free(text->bytes);
	else give(text, out);
	memset(text, 0, sizeof *text);
}

int sq_prepare(sq_database *database, const char *sql, int length, sq_statement **statement) {
	return check(database, sqlite3_prepare_v2(database->handle, sql, length, (sqlite3_stmt **)statement, NULL));
}

int sq_finalize(sq_database *database, sq_statement *statement) {
	return check(database, sqlite3_finalize(stmt(statement)));
}

int sq_reset(sq_database *database, sq_statement *statement) {
	return check(database, sqlite3_reset(stmt(statement)));
}

void sq_clear(sq_statement *statement) {
	if (!statement) return;
	sqlite3_reset(stmt(statement));
	sqlite3_clear_bindings(stmt(statement));
}

int sq_parameter(sq_statement *statement, const char *name) {
	return sqlite3_bind_parameter_index(stmt(statement), name);
}

void sq_bind_null(sq_statement *statement, int at) { sqlite3_bind_null(stmt(statement), at); }

void sq_bind_integer(sq_statement *statement, int at, int64_t value) {
	sqlite3_bind_int64(stmt(statement), at, value);
}

void sq_bind_real(sq_statement *statement, int at, double value) {
	sqlite3_bind_double(stmt(statement), at, value);
}

void sq_bind_text(sq_statement *statement, int at, const char *text, int length) {
	sqlite3_bind_text(stmt(statement), at, length ? text : "", length, SQLITE_TRANSIENT);
}

void sq_bind_blob(sq_statement *statement, int at, const void *bytes, int length) {
	/* Without a pointer it would be NULL. */
	sqlite3_bind_blob(stmt(statement), at, length ? bytes : "", length, SQLITE_TRANSIENT);
}

/* Adds the row and the column of a value that is in base64. */
static void add_place(Text *places, int row, const Text *name, int column) {
	if (places->length) ADD(places, ",");
	add_integer(places, row);
	ADD(places, ",");
	if (name) add(places, name->bytes, name->length);
	else add_integer(places, column);
}

/* Of two columns with one name, an object has the last. */
static int is_hidden(const Text *names, int at, int columns) {
	for (int next = at + 1; next < columns; next++) {
		if (names[next].length == names[at].length &&
			memcmp(names[next].bytes, names[at].bytes, names[at].length) == 0) return 1;
	}
	return 0;
}

int sq_fetch(sq_database *database, sq_statement *statement, int limit, int objects, sq_buffer *out) {
	sqlite3_stmt *from = stmt(statement);
	Text text = {0};
	Text blobs = {0};
	Text texts = {0};
	Text *names = NULL;
	int columns = 0;
	int rows = 0;
	int code = SQLITE_ROW;
	ADD(&text, "{\"rows\":[");
	do {
		if (limit != 0) code = sqlite3_step(from);
		/* A changed table can change the columns, and SQLite finds out in the first step. */
		if (!names && (code == SQLITE_ROW || code == SQLITE_DONE)) {
			columns = sqlite3_column_count(from);
			names = calloc((size_t)columns + 1, sizeof *names);
			if (!names) code = SQLITE_NOMEM;
			for (int at = 0; names && at < columns; at++) {
				add_chars(&names[at], sqlite3_column_name(from, at));
				if (names[at].failed) text.failed = 1;
			}
		}
		if (code != SQLITE_ROW || limit == 0) break;
		if (rows) ADD(&text, ",");
		if (objects) ADD(&text, "{");
		else ADD(&text, "[");
		int first = 1;
		for (int at = 0; at < columns; at++) {
			if (objects && is_hidden(names, at, columns)) continue;
			if (!first) ADD(&text, ",");
			first = 0;
			if (objects) {
				add(&text, names[at].bytes, names[at].length);
				ADD(&text, ":");
			}
			switch (sqlite3_column_type(from, at)) {
			case SQLITE_INTEGER: add_integer(&text, sqlite3_column_int64(from, at)); break;
			case SQLITE_FLOAT: add_real(&text, sqlite3_column_double(from, at)); break;
			case SQLITE_TEXT: {
				const unsigned char *chars = sqlite3_column_text(from, at);
				int length = sqlite3_column_bytes(from, at);
				if (!chars) text.failed = 1;
				else if (memchr(chars, 0, (size_t)length)) {
					add_blob(&text, chars, length);
					add_place(&texts, rows, objects ? &names[at] : NULL, at);
				} else add_string(&text, chars, length);
				break;
			}
			case SQLITE_BLOB: {
				const unsigned char *bytes = sqlite3_column_blob(from, at);
				add_blob(&text, bytes, sqlite3_column_bytes(from, at));
				add_place(&blobs, rows, objects ? &names[at] : NULL, at);
				break;
			}
			default: ADD(&text, "null");
			}
		}
		if (objects) ADD(&text, "}");
		else ADD(&text, "]");
		rows++;
	} while (limit < 0 || rows < limit);
	if (code == SQLITE_ROW || code == SQLITE_DONE) {
		ADD(&text, "],\"names\":[");
		for (int at = 0; at < columns; at++) {
			if (at) ADD(&text, ",");
			add(&text, names[at].bytes, names[at].length);
		}
		ADD(&text, "],\"blobs\":[");
		add(&text, blobs.bytes ? blobs.bytes : "", blobs.length);
		ADD(&text, "],\"texts\":[");
		add(&text, texts.bytes ? texts.bytes : "", texts.length);
		ADD(&text, "],\"changes\":");
		add_integer(&text, sqlite3_changes(database->handle));
		ADD(&text, ",\"lastInsertRowId\":");
		add_integer(&text, sqlite3_last_insert_rowid(database->handle));
		ADD(&text, "}");
		code = text.failed || blobs.failed || texts.failed ? fail(database, SQLITE_NOMEM, NULL) : SQLITE_OK;
	} else {
		fail(database, code, NULL);
		/* It would stay open, and no transaction could end. Other errors are for `sq_finalize` too. */
		if ((code & 0xff) == SQLITE_BUSY) sqlite3_reset(from);
	}
	for (int at = 0; names && at < columns; at++) free(names[at].bytes);
	free(names);
	free(blobs.bytes);
	free(texts.bytes);
	if (code == SQLITE_OK) give(&text, out);
	else free(text.bytes);
	return code;
}

static sqlite3_session *session_of(sq_session *session) { return (sqlite3_session *)session; }

int sq_session_create(sq_database *database, const char *name, sq_session **session) {
	return check(database, sqlite3session_create(database->handle, name, (sqlite3_session **)session));
}

void sq_session_delete(sq_session *session) { sqlite3session_delete(session_of(session)); }

int sq_session_attach(sq_database *database, sq_session *session, const char *table) {
	return check(database, sqlite3session_attach(session_of(session), table));
}

void sq_session_enable(sq_session *session, int enabled) {
	sqlite3session_enable(session_of(session), enabled);
}

int sq_session_changeset(sq_database *database, sq_session *session, sq_buffer *out) {
	int length = 0;
	void *bytes = NULL;
	int code = check(database, sqlite3session_changeset(session_of(session), &length, &bytes));
	return code == SQLITE_OK ? take(database, bytes, length, out) : code;
}

int sq_changeset_invert(sq_database *database, const void *changeset, int length, sq_buffer *out) {
	int size = 0;
	void *bytes = NULL;
	int code = check(database, sqlite3changeset_invert(length, changeset, &size, &bytes));
	return code == SQLITE_OK ? take(database, bytes, size, out) : code;
}

static int replace(void *data, int conflict, sqlite3_changeset_iter *change) {
	(void)data;
	(void)conflict;
	(void)change;
	return SQLITE_CHANGESET_REPLACE;
}

int sq_changeset_apply(sq_database *database, const void *changeset, int length) {
	return check(database, sqlite3changeset_apply(database->handle, length, (void *)changeset, NULL, replace, NULL));
}
