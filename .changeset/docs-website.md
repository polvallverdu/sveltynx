---
"@sveltynx/kit": patch
"@sveltynx/cli": patch
---

`@sveltynx/kit/to-web` exports the transform the website build uses, so a page can compile an example in the browser. The CSS that `sveltynx theme` makes comes from a file without Node's APIs, which the website's theme editor uses too
