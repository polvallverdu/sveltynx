---
"@sveltynx/kit": patch
---

On the phone, a link or `goto()` to a tab with a search in the address, such as `goto('/scan?find=ABC')`, opens that tab, and its first page gets the new `page.url`. It opened over the current tab before. From the tab itself, the page that is open now changes its address too, where a second one opened over it.
