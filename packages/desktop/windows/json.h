#pragma once

// Enough JSON for the props and options the kit passes as strings: objects, arrays, strings,
// numbers, booleans and null. Numbers keep their text too, so an id may be either.

#include <cstdlib>
#include <map>
#include <string>
#include <vector>

namespace sveltynx::win::json {

struct Value {
    enum Type { Null, Bool, Number, String, Array, Object } type = Null;
    bool boolean = false;
    double number = 0;
    std::string text;
    std::vector<Value> items;
    std::map<std::string, Value> fields;

    const Value& Get(const std::string& key) const {
        static const Value none;
        auto it = fields.find(key);
        return it == fields.end() ? none : it->second;
    }
};

namespace detail {
inline void Space(const char*& at) {
    while (*at == ' ' || *at == '\n' || *at == '\r' || *at == '\t') ++at;
}

inline void Utf8(std::string& out, unsigned code) {
    if (code < 0x80) out += (char)code;
    else if (code < 0x800) { out += (char)(0xc0 | (code >> 6)); out += (char)(0x80 | (code & 0x3f)); }
    else if (code < 0x10000) {
        out += (char)(0xe0 | (code >> 12)); out += (char)(0x80 | ((code >> 6) & 0x3f)); out += (char)(0x80 | (code & 0x3f));
    } else {
        out += (char)(0xf0 | (code >> 18)); out += (char)(0x80 | ((code >> 12) & 0x3f));
        out += (char)(0x80 | ((code >> 6) & 0x3f)); out += (char)(0x80 | (code & 0x3f));
    }
}

inline std::string String(const char*& at) {
    std::string out;
    ++at;
    while (*at && *at != '"') {
        if (*at != '\\') { out += *at++; continue; }
        ++at;
        switch (*at) {
            case 'n': out += '\n'; break;
            case 't': out += '\t'; break;
            case 'r': out += '\r'; break;
            case 'b': out += '\b'; break;
            case 'f': out += '\f'; break;
            case 'u': {
                unsigned code = std::strtoul(std::string(at + 1, 4).c_str(), nullptr, 16);
                at += 4;
                if (code >= 0xd800 && code < 0xdc00 && at[1] == '\\' && at[2] == 'u') {
                    const unsigned low = std::strtoul(std::string(at + 3, 4).c_str(), nullptr, 16);
                    code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
                    at += 6;
                }
                Utf8(out, code);
                break;
            }
            default: if (*at) out += *at;
        }
        if (*at) ++at;
    }
    if (*at == '"') ++at;
    return out;
}

inline Value Parse(const char*& at, int depth = 0) {
    Value value;
    Space(at);
    if (depth > 64) return value;
    if (*at == '{') {
        value.type = Value::Object;
        ++at;
        for (Space(at); *at && *at != '}'; Space(at)) {
            if (*at != '"') break;
            std::string key = String(at);
            Space(at);
            if (*at == ':') ++at;
            value.fields[key] = Parse(at, depth + 1);
            Space(at);
            if (*at == ',') ++at;
        }
        if (*at == '}') ++at;
    } else if (*at == '[') {
        value.type = Value::Array;
        ++at;
        for (Space(at); *at && *at != ']'; Space(at)) {
            value.items.push_back(Parse(at, depth + 1));
            Space(at);
            if (*at == ',') ++at;
        }
        if (*at == ']') ++at;
    } else if (*at == '"') {
        value.type = Value::String;
        value.text = String(at);
    } else if (!strncmp(at, "true", 4)) {
        value.type = Value::Bool;
        value.boolean = true;
        at += 4;
    } else if (!strncmp(at, "false", 5)) {
        value.type = Value::Bool;
        at += 5;
    } else if (!strncmp(at, "null", 4)) {
        at += 4;
    } else {
        char* end = nullptr;
        value.number = std::strtod(at, &end);
        if (end == at) { ++at; return value; }
        value.type = Value::Number;
        value.text = std::string(at, end - at);
        at = end;
    }
    return value;
}
}  // namespace detail

inline Value Parse(const std::string& text) {
    const char* at = text.c_str();
    return detail::Parse(at);
}

}  // namespace sveltynx::win::json
