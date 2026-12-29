#include <cmath>
#include <limits>
#include <memory>
#include <unordered_map>

#include <napi.h>

extern "C" {
#include "sveltynx_sqlite_c.h"
}

namespace {
[[noreturn]] void Fail(Napi::Env env, const char* code, const char* message) {
    auto error = Napi::Error::New(env, message);
    error.Value().Set("code", code);
    throw error;
}

/** Tells what `sq_error` has about a database that did not open, and closes it. */
[[noreturn]] void FailToOpen(Napi::Env env, sq_database* database, int code, const char* name) {
    const std::string message = sq_error(database);
    sq_close(database);
    Fail(env, code == SQ_NO_ENCRYPTION ? "ERR_NO_ENCRYPTION" : code == SQ_WRONG_KEY ? "ERR_WRONG_ENCRYPTION_KEY" : name,
         message.c_str());
}

/** Gives whether it did anything. */
Napi::Value Encrypt(const Napi::CallbackInfo& info) {
    const auto path = info[0].As<Napi::String>().Utf8Value();
    const auto key = info[1].As<Napi::String>().Utf8Value();
    const auto old_key = info[2].IsString() ? info[2].As<Napi::String>().Utf8Value() : std::string();
    sq_database* database = nullptr;
    int changed = 0;
    const int code = sq_encrypt(path.c_str(), key.c_str(), info[2].IsString() ? old_key.c_str() : nullptr, &changed, &database);
    if (code != 0) FailToOpen(info.Env(), database, code, "ERR_ENCRYPT_DATABASE");
    sq_close(database);
    return Napi::Boolean::New(info.Env(), changed != 0);
}

int Length(Napi::Env env, size_t size) {
    if (size > std::numeric_limits<int>::max()) {
        throw Napi::RangeError::New(env, "SQLite input is too large");
    }
    return static_cast<int>(size);
}

struct Bytes : sq_buffer {
    Bytes() : sq_buffer{} {}
    ~Bytes() { sq_free(bytes); }
    Napi::String Text(Napi::Env env) const { return Napi::String::New(env, bytes ? bytes : "", length); }
    Napi::Buffer<char> Buffer(Napi::Env env) const {
        return Napi::Buffer<char>::Copy(env, bytes ? bytes : "", length);
    }
};

void BindValue(sq_statement* statement, int at, const Napi::Value& value) {
    if (value.IsNull() || value.IsUndefined()) {
        sq_bind_null(statement, at);
    } else if (value.IsBoolean()) {
        sq_bind_integer(statement, at, value.As<Napi::Boolean>().Value());
    } else if (value.IsNumber()) {
        const double number = value.As<Napi::Number>().DoubleValue();
        if (std::trunc(number) == number && std::abs(number) < 9e18) {
            sq_bind_integer(statement, at, static_cast<int64_t>(number));
        } else {
            sq_bind_real(statement, at, number);
        }
    } else if (value.IsString()) {
        const auto text = value.As<Napi::String>().Utf8Value();
        sq_bind_text(statement, at, text.data(), Length(value.Env(), text.size()));
    } else if (value.IsBuffer()) {
        const auto bytes = value.As<Napi::Buffer<char>>();
        sq_bind_blob(statement, at, bytes.Data(), Length(value.Env(), bytes.Length()));
    } else {
        Fail(value.Env(), "ERR_INVALID_BIND_PARAMETER", "SQLite cannot bind an object as a parameter");
    }
}

void Bind(sq_statement* statement, const Napi::Value& params) {
    if (params.IsArray()) {
        const auto list = params.As<Napi::Array>();
        for (uint32_t i = 0; i < list.Length(); i++) {
            BindValue(statement, i + 1, list.Get(i));
        }
    } else if (params.IsObject()) {
        const auto object = params.As<Napi::Object>();
        const auto names = object.GetPropertyNames();
        for (uint32_t i = 0; i < names.Length(); i++) {
            const auto name = names.Get(i).As<Napi::String>();
            const int at = sq_parameter(statement, name.Utf8Value().c_str());
            if (at) BindValue(statement, at, object.Get(name));
        }
    }
}

class Database : public Napi::ObjectWrap<Database> {
public:
    explicit Database(const Napi::CallbackInfo& info) : ObjectWrap(info) {
        const auto path = info[0].As<Napi::String>().Utf8Value();
        const char* bytes = nullptr;
        size_t size = 0;
        if (info[1].IsBuffer()) {
            const auto source = info[1].As<Napi::Buffer<char>>();
            size = source.Length();
            bytes = size ? source.Data() : "";
        }
        const auto key = info[3].IsString() ? info[3].As<Napi::String>().Utf8Value() : std::string();
        const int code = sq_open(path.c_str(), info[3].IsString() ? key.c_str() : nullptr, bytes, size, &db_);
        if (code != 0) {
            auto* failed = db_;
            db_ = nullptr;
            FailToOpen(info.Env(), failed, code, "ERR_OPEN_DATABASE");
        }
        if (info[2].ToBoolean()) sq_watch(db_);
    }

    ~Database() override {
        if (!db_) return;
        ReleaseSessions();
        ReleaseStatements();
        sq_close(db_);
    }

    static Napi::Object Init(Napi::Env env, Napi::Object exports) {
        exports.Set("encrypt", Napi::Function::New(env, Encrypt));
        exports.Set("Database", DefineClass(env, "Database", {
            InstanceMethod("close", &Database::Close),
            InstanceMethod("inTransaction", &Database::InTransaction),
            InstanceMethod("exec", &Database::Exec),
            InstanceMethod("serialize", &Database::Serialize),
            InstanceMethod("backup", &Database::Backup),
            InstanceMethod("loadExtension", &Database::LoadExtension),
            InstanceMethod("changes", &Database::Changes),
            InstanceMethod("prepare", &Database::Prepare),
            InstanceMethod("fetch", &Database::Fetch),
            InstanceMethod("query", &Database::Query),
            InstanceMethod("reset", &Database::Reset),
            InstanceMethod("finalize", &Database::FinalizeStatement),
            InstanceMethod("createSession", &Database::CreateSession),
            InstanceMethod("closeSession", &Database::CloseSession),
            InstanceMethod("attach", &Database::Attach),
            InstanceMethod("enable", &Database::Enable),
            InstanceMethod("changeset", &Database::Changeset),
            InstanceMethod("invert", &Database::Invert),
            InstanceMethod("apply", &Database::Apply),
        }));
        return exports;
    }

private:
    sq_database* db_ = nullptr;
    uint32_t next_id_ = 1;
    std::unordered_map<uint32_t, sq_statement*> statements_;
    std::unordered_map<uint32_t, sq_session*> sessions_;

    sq_database* Open(Napi::Env env) const {
        if (!db_) Closed(env);
        return db_;
    }

    [[noreturn]] static void Closed(Napi::Env env) {
        Fail(env, "ERR_ACCESS_CLOSED_RESOURCE", "Access to closed resource");
    }

    void Check(Napi::Env env, int code) const {
        if (code) Fail(env, "ERR_INTERNAL_SQLITE_ERROR", sq_error(db_));
    }

    void ReleaseSessions() {
        for (const auto& [id, session] : sessions_) sq_session_delete(session);
        sessions_.clear();
    }

    void ReleaseStatements() {
        for (const auto& [id, statement] : statements_) sq_finalize(db_, statement);
        statements_.clear();
    }

    void Close(const Napi::CallbackInfo& info) {
        auto db = Open(info.Env());
        if (info[0].ToBoolean()) ReleaseStatements();
        for (const auto& [id, statement] : statements_) {
            if (statement) Fail(info.Env(), "ERR_INTERNAL_SQLITE_ERROR", "There are open statements");
        }
        ReleaseSessions();
        Check(info.Env(), sq_close(db));
        db_ = nullptr;
        statements_.clear();
    }

    Napi::Value InTransaction(const Napi::CallbackInfo& info) {
        return Napi::Boolean::New(info.Env(), sq_in_transaction(Open(info.Env())) != 0);
    }

    void Exec(const Napi::CallbackInfo& info) {
        const auto sql = info[0].As<Napi::String>().Utf8Value();
        Check(info.Env(), sq_exec(Open(info.Env()), sql.c_str()));
    }

    Napi::Value Serialize(const Napi::CallbackInfo& info) {
        const auto name = info[0].As<Napi::String>().Utf8Value();
        Bytes output;
        Check(info.Env(), sq_serialize(Open(info.Env()), name.c_str(), &output));
        return output.Buffer(info.Env());
    }

    void Backup(const Napi::CallbackInfo& info) {
        const auto to_name = info[0].As<Napi::String>().Utf8Value();
        const auto from_name = info[2].As<Napi::String>().Utf8Value();
        const auto source = Database::Unwrap(info[1].As<Napi::Object>());
        Check(info.Env(), sq_backup(Open(info.Env()), to_name.c_str(),
                                   source->Open(info.Env()), from_name.c_str()));
    }

    void LoadExtension(const Napi::CallbackInfo& info) {
        const auto path = info[0].As<Napi::String>().Utf8Value();
        const bool has_entry = info[1].IsString();
        const auto entry = has_entry ? info[1].As<Napi::String>().Utf8Value() : std::string();
        Check(info.Env(), sq_load_extension(Open(info.Env()), path.c_str(),
                                           has_entry ? entry.c_str() : nullptr));
    }

    Napi::Value Changes(const Napi::CallbackInfo& info) {
        Bytes output;
        sq_changes(Open(info.Env()), &output);
        if (!output.bytes) return info.Env().Null();
        return output.Text(info.Env());
    }

    sq_statement* Compile(const Napi::Value& source) {
        const auto sql = source.As<Napi::String>().Utf8Value();
        sq_statement* statement = nullptr;
        Check(source.Env(), sq_prepare(Open(source.Env()), sql.c_str(),
                                      Length(source.Env(), sql.size()), &statement));
        return statement;
    }

    sq_statement* Statement(const Napi::Value& key) {
        auto found = statements_.find(key.As<Napi::Number>().Uint32Value());
        if (found == statements_.end()) Closed(key.Env());
        return found->second;
    }

    Napi::Value Prepare(const Napi::CallbackInfo& info) {
        const auto statement = Compile(info[0]);
        const uint32_t id = next_id_++;
        statements_.emplace(id, statement);
        return Napi::Number::New(info.Env(), id);
    }

    Napi::Value Rows(Napi::Env env, sq_statement* statement, int limit, bool objects) {
        Bytes output;
        Check(env, sq_fetch(Open(env), statement, limit, objects, &output));
        return output.Text(env);
    }

    Napi::Value Fetch(const Napi::CallbackInfo& info) {
        const auto statement = Statement(info[0]);
        if (!info[1].IsNull() && !info[1].IsUndefined()) {
            sq_clear(statement);
            Bind(statement, info[1]);
        }
        return Rows(info.Env(), statement, info[2].As<Napi::Number>().Int32Value(),
                    info[3].As<Napi::Boolean>().Value());
    }

    Napi::Value Query(const Napi::CallbackInfo& info) {
        const auto statement = Compile(info[0]);
        const auto release = [this](sq_statement* value) { sq_finalize(db_, value); };
        const std::unique_ptr<sq_statement, decltype(release)> owner(statement, release);
        Bind(statement, info[1]);
        return Rows(info.Env(), statement, info[2].As<Napi::Number>().Int32Value(), true);
    }

    void Reset(const Napi::CallbackInfo& info) {
        Check(info.Env(), sq_reset(Open(info.Env()), Statement(info[0])));
    }

    void FinalizeStatement(const Napi::CallbackInfo& info) {
        const auto statement = Statement(info[0]);
        statements_.erase(info[0].As<Napi::Number>().Uint32Value());
        Check(info.Env(), sq_finalize(Open(info.Env()), statement));
    }

    sq_session* Session(const Napi::Value& key) {
        auto found = sessions_.find(key.As<Napi::Number>().Uint32Value());
        if (found == sessions_.end()) Closed(key.Env());
        return found->second;
    }

    Napi::Value CreateSession(const Napi::CallbackInfo& info) {
        const auto name = info[0].As<Napi::String>().Utf8Value();
        sq_session* session = nullptr;
        Check(info.Env(), sq_session_create(Open(info.Env()), name.c_str(), &session));
        const uint32_t id = next_id_++;
        sessions_.emplace(id, session);
        return Napi::Number::New(info.Env(), id);
    }

    void CloseSession(const Napi::CallbackInfo& info) {
        sq_session_delete(Session(info[0]));
        sessions_.erase(info[0].As<Napi::Number>().Uint32Value());
    }

    void Attach(const Napi::CallbackInfo& info) {
        const bool has_table = info[1].IsString();
        const auto table = has_table ? info[1].As<Napi::String>().Utf8Value() : std::string();
        Check(info.Env(), sq_session_attach(Open(info.Env()), Session(info[0]),
                                           has_table ? table.c_str() : nullptr));
    }

    void Enable(const Napi::CallbackInfo& info) {
        sq_session_enable(Session(info[0]), info[1].As<Napi::Boolean>().Value());
    }

    Napi::Value Changeset(const Napi::CallbackInfo& info) {
        Bytes output;
        Check(info.Env(), sq_session_changeset(Open(info.Env()), Session(info[0]), &output));
        return output.Buffer(info.Env());
    }

    Napi::Value Invert(const Napi::CallbackInfo& info) {
        const auto changeset = info[0].As<Napi::Buffer<char>>();
        Bytes output;
        Check(info.Env(), sq_changeset_invert(Open(info.Env()), changeset.Data(),
                                             Length(info.Env(), changeset.Length()), &output));
        return output.Buffer(info.Env());
    }

    void Apply(const Napi::CallbackInfo& info) {
        const auto changeset = info[0].As<Napi::Buffer<char>>();
        Check(info.Env(), sq_changeset_apply(Open(info.Env()), changeset.Data(),
                                            Length(info.Env(), changeset.Length())));
    }
};

Napi::Object Init(Napi::Env env, Napi::Object exports) { return Database::Init(env, exports); }
}  // namespace

NODE_API_MODULE(sveltynx_sqlite, Init)
