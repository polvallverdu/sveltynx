---
"@sveltynx/sqlite": minor
---

On the website, several tabs can use the same database. Before, a second one got an error. The tabs take turns with the files. `addDatabaseChangeListener` hears what other tabs commit. In Safari, a function that ends in `Sync` no longer hangs when it makes a file larger
