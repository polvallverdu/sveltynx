---
"@sveltynx/sqlite": minor
"@sveltynx/cli": minor
"@sveltynx/desktop": minor
---

`@sveltynx/sqlite` can encrypt databases on the phone, with files like those of SQLCipher 4. Set `sqlite: { useSQLCipher: true }` in `sveltynx.config.js`, build the app again, and give `openDatabaseAsync` an `encryptionKey`. `encryptDatabaseAsync` encrypts a database that is there already, and changes a key. An app without it throws for a key, also for `PRAGMA key`, which did nothing before.
