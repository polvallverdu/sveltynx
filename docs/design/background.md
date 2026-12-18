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

| Package                     | Android                                                                    | iOS                                                  |
| --------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------- |
| `@sveltynx/task-manager`    | nothing: the core has it                                                   | nothing                                              |
| `@sveltynx/background-task` | WorkManager, one periodic worker for all tasks                             | `BGTaskScheduler`, one `BGProcessingTask`            |
| `@sveltynx/location`        | `PendingIntent` updates, a foreground service when asked, proximity alerts | `CLLocationManager` with background updates, regions |
| `@sveltynx/notifications`   | Firebase's service runs the task                                           | `didReceiveRemoteNotification`                       |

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

On the Android 16 emulator, release build of `examples/background`, 18 December 2026:

- Cold wake: the app was sent home and killed (`am kill`), then WorkManager's job started the process.
  From `Start proc` to the task's first line: 93 ms. The engine loaded the app's JavaScript in 27 ms
  (`Background tasks ready in 27 ms`). With the process already up: 93 to 317 ms.
- Memory (`dumpsys meminfo`, total PSS): 29 MB 4 s into a task and 33 MB at 10 s, in a process with no
  page. The same app with its page open: 57 MB. The process before the engine starts: 19 to 24 MB.
- Reboot: the location request and the geofence were back 20 s after boot (`dumpsys location`),
  through `LocationBoot`. The process it started ran the location task and the geofence's enter, with
  no page. WorkManager's job was back too.
- Doze (`deviceidle force-idle`): with the foreground service, five location tasks ran 2 to 3 s
  apart. A job forced with `cmd jobscheduler run -f` in Doze ran too.
- Without the foreground service, a closed app's location request is `{bg} @+10m`, and its geofence is
  looked at every 30 minutes (`dumpsys location`). That is Android's own limit; Google Play services'
  geofencing is quicker and is not used here.

On the iPhone 17 Simulator, iOS 26.5, release build, by the Mac thread on branch `background-ios`:

- The check page passed 12 of 12, in release and debug builds.
- Location updates and a geofence's exit and enter ran tasks with no page. A geofence exit relaunched
  an app that was terminated: the engine was ready in 17 ms and the task ran 609 ms after the process
  started.
- Memory (`vmmap`): 55.8 MB with the page open, 31.4 MB during a 20 s task with no page.
- With a temporary change that skipped the page and called the worker directly: the engine was ready
  in 19 ms; the first task finished 913 ms after the process started, 318 ms after it was asked; a
  second, in the same engine, took 87 ms.
- Not checked in the Simulator: `BGTaskScheduler.submit` fails there (error 1, unavailable), and the
  debugger's `_simulateLaunchForTaskWithIdentifier` ran nothing. `xcrun simctl push` did not reach
  `didReceiveRemoteNotification`; calling the app delegate directly ran the push task. Both need an
  iPhone.

## What building it changed

- `LynxBackgroundRuntime.evaluateTemplateBundle` takes the script's URL, not the bundle's: with the
  bundle's name, Lynx tried to fetch it again and failed. `/app-service.js` works.
- The task's engine has no `Array.prototype.at`.
- On iOS, Lynx gives `presetData`'s `true` to JavaScript as `1`.
- WorkManager runs new periodic work at once while the app is open, and refuses a forced run before
  the period. A work registered again with the same interval keeps its time.
- Calls from the task's JavaScript arrive on its own thread; native modules expect the main thread,
  so every module call hops there.

## Not in it

- `expo-background-fetch` (deprecated in Expo for `expo-background-task`).
- Tasks defined outside `src/tasks.ts`.
- Running an app's Svelte pages without a screen.
