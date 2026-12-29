#include <jni.h>
#include <stdlib.h>

#include "sveltynx_sqlite_c.h"

/* The other side of `Native.kt`. A string comes as UTF-8 that ends with a zero. */
#define NATIVE(type, name, ...) \
	JNIEXPORT type JNICALL Java_dev_sveltynx_sqlite_Native_##name(JNIEnv *env, jobject self, ##__VA_ARGS__)

#define DATABASE ((sq_database *)(intptr_t)database)
#define STATEMENT ((sq_statement *)(intptr_t)statement)
#define SESSION ((sq_session *)(intptr_t)session)

typedef struct {
	jbyteArray array;
	jbyte *bytes;
	jsize length;
} Bytes;

static Bytes borrow(JNIEnv *env, jbyteArray array) {
	Bytes bytes = {array, NULL, 0};
	if (array) {
		bytes.bytes = (*env)->GetByteArrayElements(env, array, NULL);
		bytes.length = bytes.bytes ? (*env)->GetArrayLength(env, array) : 0;
	}
	return bytes;
}

static void give_back(JNIEnv *env, Bytes bytes) {
	if (bytes.bytes) (*env)->ReleaseByteArrayElements(env, bytes.array, bytes.bytes, JNI_ABORT);
}

static const char *text(Bytes bytes) { return (const char *)bytes.bytes; }

/* Null if there are none. If Java has no memory for them, it throws. */
static jbyteArray array(JNIEnv *env, int code, sq_buffer *buffer) {
	if (code || !buffer->bytes) return NULL;
	jbyteArray bytes = (*env)->NewByteArray(env, (jsize)buffer->length);
	if (bytes) (*env)->SetByteArrayRegion(env, bytes, 0, (jsize)buffer->length, (const jbyte *)buffer->bytes);
	sq_free(buffer->bytes);
	return bytes;
}

NATIVE(jint, open, jbyteArray path, jbyteArray key, jbyteArray data, jlongArray out) {
	Bytes at = borrow(env, path);
	Bytes secret = borrow(env, key);
	Bytes with = borrow(env, data);
	sq_database *database = NULL;
	int code = sq_open(text(at), text(secret), with.bytes, with.length, &database);
	jlong handle = (jlong)(intptr_t)database;
	(*env)->SetLongArrayRegion(env, out, 0, 1, &handle);
	give_back(env, with);
	give_back(env, secret);
	give_back(env, at);
	return code;
}

NATIVE(jint, encrypt, jbyteArray path, jbyteArray key, jbyteArray oldKey, jlongArray out) {
	Bytes at = borrow(env, path);
	Bytes secret = borrow(env, key);
	Bytes old = borrow(env, oldKey);
	sq_database *database = NULL;
	int changed = 0;
	int code = sq_encrypt(text(at), text(secret), text(old), &changed, &database);
	jlong answers[] = {(jlong)(intptr_t)database, changed};
	(*env)->SetLongArrayRegion(env, out, 0, 2, answers);
	give_back(env, old);
	give_back(env, secret);
	give_back(env, at);
	return code;
}

NATIVE(jint, close, jlong database) { return sq_close(DATABASE); }

NATIVE(jbyteArray, error, jlong database) {
	const char *message = sq_error(DATABASE);
	jsize length = (jsize)__builtin_strlen(message);
	jbyteArray bytes = (*env)->NewByteArray(env, length);
	if (bytes) (*env)->SetByteArrayRegion(env, bytes, 0, length, (const jbyte *)message);
	return bytes;
}

NATIVE(void, interrupt, jlong database) { sq_interrupt(DATABASE); }

NATIVE(jboolean, inTransaction, jlong database) { return (jboolean)sq_in_transaction(DATABASE); }

NATIVE(jint, exec, jlong database, jbyteArray sql) {
	Bytes source = borrow(env, sql);
	int code = sq_exec(DATABASE, text(source));
	give_back(env, source);
	return code;
}

NATIVE(jint, loadExtension, jlong database, jbyteArray path, jbyteArray entry) {
	Bytes at = borrow(env, path);
	Bytes start = borrow(env, entry);
	int code = sq_load_extension(DATABASE, text(at), text(start));
	give_back(env, start);
	give_back(env, at);
	return code;
}

NATIVE(jbyteArray, serialize, jlong database, jbyteArray name) {
	Bytes which = borrow(env, name);
	sq_buffer out = {0};
	int code = sq_serialize(DATABASE, text(which), &out);
	give_back(env, which);
	return array(env, code, &out);
}

NATIVE(jint, backup, jlong database, jbyteArray name, jlong from, jbyteArray fromName) {
	Bytes to_name = borrow(env, name);
	Bytes from_name = borrow(env, fromName);
	int code = sq_backup(DATABASE, text(to_name), (sq_database *)(intptr_t)from, text(from_name));
	give_back(env, from_name);
	give_back(env, to_name);
	return code;
}

NATIVE(void, watch, jlong database) { sq_watch(DATABASE); }

NATIVE(jbyteArray, changes, jlong database) {
	sq_buffer out = {0};
	sq_changes(DATABASE, &out);
	return array(env, 0, &out);
}

NATIVE(jint, prepare, jlong database, jbyteArray sql, jlongArray out) {
	Bytes source = borrow(env, sql);
	sq_statement *statement = NULL;
	int code = sq_prepare(DATABASE, text(source), source.length, &statement);
	jlong handle = (jlong)(intptr_t)statement;
	(*env)->SetLongArrayRegion(env, out, 0, 1, &handle);
	give_back(env, source);
	return code;
}

NATIVE(jint, finalize, jlong database, jlong statement) { return sq_finalize(DATABASE, STATEMENT); }

NATIVE(jint, reset, jlong database, jlong statement) { return sq_reset(DATABASE, STATEMENT); }

NATIVE(void, clear, jlong statement) { sq_clear(STATEMENT); }

NATIVE(jint, parameter, jlong statement, jbyteArray name) {
	Bytes which = borrow(env, name);
	int at = sq_parameter(STATEMENT, text(which));
	give_back(env, which);
	return at;
}

NATIVE(void, bindNull, jlong statement, jint at) { sq_bind_null(STATEMENT, at); }

NATIVE(void, bindInteger, jlong statement, jint at, jlong value) { sq_bind_integer(STATEMENT, at, value); }

NATIVE(void, bindReal, jlong statement, jint at, jdouble value) { sq_bind_real(STATEMENT, at, value); }

NATIVE(void, bindText, jlong statement, jint at, jbyteArray value) {
	Bytes bytes = borrow(env, value);
	sq_bind_text(STATEMENT, at, text(bytes), bytes.length);
	give_back(env, bytes);
}

NATIVE(void, bindBlob, jlong statement, jint at, jbyteArray value) {
	Bytes bytes = borrow(env, value);
	sq_bind_blob(STATEMENT, at, bytes.bytes, bytes.length);
	give_back(env, bytes);
}

NATIVE(jbyteArray, fetch, jlong database, jlong statement, jint limit, jboolean objects) {
	sq_buffer out = {0};
	int code = sq_fetch(DATABASE, STATEMENT, limit, objects, &out);
	return array(env, code, &out);
}

NATIVE(jint, createSession, jlong database, jbyteArray name, jlongArray out) {
	Bytes which = borrow(env, name);
	sq_session *session = NULL;
	int code = sq_session_create(DATABASE, text(which), &session);
	jlong handle = (jlong)(intptr_t)session;
	(*env)->SetLongArrayRegion(env, out, 0, 1, &handle);
	give_back(env, which);
	return code;
}

NATIVE(void, deleteSession, jlong session) { sq_session_delete(SESSION); }

NATIVE(jint, attach, jlong database, jlong session, jbyteArray table) {
	Bytes name = borrow(env, table);
	int code = sq_session_attach(DATABASE, SESSION, text(name));
	give_back(env, name);
	return code;
}

NATIVE(void, enable, jlong session, jboolean enabled) { sq_session_enable(SESSION, enabled); }

NATIVE(jbyteArray, changeset, jlong database, jlong session) {
	sq_buffer out = {0};
	int code = sq_session_changeset(DATABASE, SESSION, &out);
	return array(env, code, &out);
}

NATIVE(jbyteArray, invert, jlong database, jbyteArray changeset) {
	Bytes bytes = borrow(env, changeset);
	sq_buffer out = {0};
	int code = sq_changeset_invert(DATABASE, bytes.bytes, bytes.length, &out);
	give_back(env, bytes);
	return array(env, code, &out);
}

NATIVE(jint, apply, jlong database, jbyteArray changeset) {
	Bytes bytes = borrow(env, changeset);
	int code = sq_changeset_apply(DATABASE, bytes.bytes, bytes.length);
	give_back(env, bytes);
	return code;
}
