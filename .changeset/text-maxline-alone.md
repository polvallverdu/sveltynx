---
"sveltynx": patch
---

`text-maxline` alone cuts a `<text>`. On Android the lines after the last one were still drawn, over what is below, unless the text also had `text-overflow: ellipsis`. It now ends in three dots, as on the website.
