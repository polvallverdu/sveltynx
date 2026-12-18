# Background tasks

A design, written on 18 December 2026, before it was built. [What building it changed](#what-building-it-changed)
says what has since.

- **[source]**: read in source code or official docs.
- **[measured]**: run for this document.
- **[assumed]**: not checked yet. The step that builds it has to.

## The decisions

1. Expo's packages and names: `@sveltynx/task-manager` (`defineTask`), `@sveltynx/background-task`
   (periodic work), and `startLocationUpdatesAsync` and `startGeofencingAsync` in
   `@sveltynx/location`. `@sveltynx/notifications` gets `registerTaskAsync` for pushes.
2. Tasks are defined in one file, `src/tasks.ts`. It is the "top level of the app" that Expo asks for.
   Pages are not loaded when the phone wakes the app, so a task defined in a page cannot run.
3. Tasks run on Lynx's **background thread**, never on the thread that draws. The phone wakes the app
   without a screen, and the same code runs whether the app is open or not.
4. Without a screen the engine is Lynx's own `LynxBackgroundRuntime`: a JavaScript engine with native
   modules and no view. It runs the background half of the app's own bundle. There is no second bundle.
5. A task's runtime is its own, also when the app is open. It shares no JavaScript state with the
   pages. Tasks and pages share data through storage, as Expo apps do between launches anyway.
6. The phone decides when. WorkManager and `BGTaskScheduler` run periodic work at most every 15
   minutes, later on a phone that sleeps. Nothing promises an exact time.
7. Web: nothing runs in the background. The functions are there, say "not available", and
   `defineTask` keeps its tasks so the same `src/tasks.ts` builds.

## How the app finds its tasks

```
src/tasks.ts          defineTask("sync", async () => { ... })
        │ the build adds it to both halves of the bundle
        ▼
main thread:          defineTask only remembers the names, for isTaskDefined and registerTaskAsync
background thread:    in the app's own page: not loaded
                      without a page: loaded, and runs tasks when the phone asks
```

- The build looks for `src/tasks.ts` (or `.js`). `sveltynx({ tasks: "src/other.ts" })` names another.
- The background half imports it only when the engine says it is the task runtime
  (`lynx.__presetData.sveltynxTasks`), with an import that the bundler keeps in the same file. The app's
  own page does not pay for it.
- When the file has run, the runtime tells the native side the names it defined. The native side
  then sends each waiting task, and the runtime answers when the task's promise settles.
- A task that fires and is not defined is unregistered, with a warning, as in Expo.

## The native side

Common to both platforms, in `packages/android` and `packages/ios` (it is small, and three packages
need it):

- **`Tasks`**: the registry of registered tasks (name, type, options), kept in the app's own storage.
  The `TaskManager` built-in module reads it for `getRegisteredTasksAsync` and the like.
- **`TaskRuntime`**: starts a `LynxBackgroundRuntime` with the app's modules, loads the bundle (the
  update the app runs, else the one in the app), waits for the names, runs tasks one after the other,
  and stops 30 s after the last one. One per process.
- **Modules without a screen**: `ModuleHost` gets a `context` and maybe no activity. A module that
  needs a screen (permissions dialogs, pickers) throws `ERR_NO_ACTIVITY` when called from a task.

Each package brings only what it uses:

| Package                     | Android                                                      | iOS                                              |
| --------------------------- | ------------------------------------------------------------ | ------------------------------------------------ |
| `@sveltynx/task-manager`    | nothing: the core has it                                     | nothing                                          |
| `@sveltynx/background-task` | WorkManager, one periodic worker for all tasks               | `BGTaskScheduler`, one `BGProcessingTask`        |
| `@sveltynx/location`        | `PendingIntent` updates, a foreground service when asked, proximity alerts | `CLLocationManager` with background updates, regions |
| `@sveltynx/notifications`   | Firebase's service runs the task                              | `didReceiveRemoteNotification`                  |

Only an app that installs `@sveltynx/background-task` gets WorkManager (about 600 kB **[assumed]**).

### Android

- A task runs in the app's process. Android starts the process for a worker, an alarm, a location
  `PendingIntent` or a push; `Application.onCreate` starts Lynx as for the app. **[source]**
- WorkManager restarts its work after a reboot by itself. Location updates and geofences are lost on a
  reboot, so a `BOOT_COMPLETED` receiver asks for them again. **[source]**
- In the background Android gives location a few times an hour. More needs a foreground service with
  a notification (`foregroundService` in Expo's options). **[source]**
- Geofences use `LocationManager.addProximityAlert`, which needs no Google Play services. **[source]**
- A worker has 10 minutes. A broadcast has about 10 s, so a location or geofence task runs in a short
  job (`goAsync` then a `JobIntentService`-like worker) **[assumed]**.

### iOS

- `BGTaskScheduler` handlers must be registered before launch ends: `onLaunch` does it. The app needs
  `BGTaskSchedulerPermittedIdentifiers` and the `fetch` and `processing` background modes; the package's
  manifest adds them. **[source]**
- Location in the background needs the `location` background mode and "Always" permission. A region or
  a significant change relaunches a closed app; continuous updates do not after the user swiped it
  away. **[source]**
- An app the user swiped away is not woken for background fetch or a silent push. **[source]**
- The Simulator runs a task with `e -l objc -- (void)[[BGTaskScheduler sharedScheduler]
  _simulateLaunchForTaskWithIdentifier:@"..."]` in the debugger.

## Measured

To be filled in by the step that builds it: time from a cold wake to the task's first line, and the
process's memory, on the emulator, with the app swiped away, after a reboot and in Doze.

## Not in it

- `expo-background-fetch` (deprecated in Expo for `expo-background-task`).
- Tasks defined outside `src/tasks.ts`.
- Running an app's Svelte pages without a screen.
