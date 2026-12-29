---
"@sveltynx/notifications": patch
"@sveltynx/keep-awake": patch
"sveltynx": patch
---

A push, or a notification whose time came, no longer ends the app on Android while the engine of a background task runs. A task can show a notification at once there, and an open page still hears of notifications and taps after a task has run, on iOS too. A task that asked `@sveltynx/keep-awake` to keep the screen on no longer ends the app. The log no longer says that the tasks of `src/tasks.ts` were defined after the app started.
