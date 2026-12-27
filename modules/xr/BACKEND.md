# Writing a headset backend

`@sveltynx/xr` shows a film or a picture around the user. The module does the shared part: JavaScript,
the player of `@sveltynx/video`, reading pictures, the controls, the back button, and the look-around
view of phones. A backend opens the immersive space of one kind of headset and gives the module a
surface to draw on. It knows nothing of films or pictures.

## Where it goes

| Build  | Gradle                  | Folder                               |
| ------ | ----------------------- | ------------------------------------ |
| Normal | none                    | `android/src/androidxr` (Jetpack XR) |
| Quest  | `-Psveltynx.quest=true` | `android/src/quest` (Meta)           |

`android/build.gradle.kts` adds `src/<folder>/kotlin` and `src/<folder>/AndroidManifest.xml` to the
debug and release source sets, and the Jetpack XR dependencies only when the build is not for Quest.
Put Meta's dependencies in the `else` side of the same `if (!quest)`. A normal build must have none of
Meta's code, and a Quest build none of Jetpack XR or Google Play services.

Each folder has one object, `dev.sveltynx.xr.Headset`:

```kotlin
internal object Headset {
	fun backend(): ImmersiveBackend? = QuestBackend()
}
```

Null means the build has no immersive space; the module then uses the look-around view.

## The interface

All in `android/src/main/kotlin/dev/sveltynx/xr/ImmersiveBackend.kt`, free of any headset's types.
Everything runs on the main thread, and one scene is open at a time.

```kotlin
interface ImmersiveBackend {
	fun isSupported(activity: ComponentActivity): Boolean   // asked once per page
	fun open(activity: ComponentActivity, scene: Scene, host: SceneHost)
	fun update(scene: Scene)                               // size, projection or stereo changed
	fun close()                                            // from the app: surfaceGone, not closed
	fun destroy() = close()                                // the activity is going away
}

data class Scene(projection: Projection, stereo: Stereo, width: Int, height: Int, controls: View)

interface SceneHost {
	fun surfaceReady(surface: Surface)  // the module draws the film or the picture on it
	fun surfaceGone(surface: Surface)   // stop using it before this returns
	fun closed()                        // the user or the system closed it, not after close()
	fun failed(message: String)
}
```

- `Projection`: `FLAT` (a large screen in front), `HALF` (180°, equirectangular on a hemisphere),
  `FULL` (360°, equirectangular on a sphere).
- `Stereo`: `MONO`, `SIDE_BY_SIDE` (left eye on the left), `TOP_BOTTOM` (left eye on top).
- `width` and `height` are the whole frame, both eyes, in pixels; 0 until a film has loaded. Size a
  flat screen by one eye's aspect. For a picture, make the surface this size: the module draws it with
  a `Canvas`, which takes the size the consumer gives. A film's decoder sets its own.
- `controls` is a view with a close button and, for a film, Media3's controls and the subtitles. Put it
  in a panel within reach, below the gaze. `Controls.panelWidth` and `panelHeight` are its size in pixels.
- The module handles the back button with an `OnBackPressedCallback`. Call `closed()` when the system
  takes the space away by itself, such as the headset's own button to leave.
- When the space opens, hide the app's own panel; show it again when it closes.

`AndroidXrBackend.kt` in `src/androidxr` is a complete example.

### Panels

`<Panel>` asks the backend for two more methods. Both have defaults, so a backend without panels
leaves them out, and `<Panel>`'s children then stay on the page.

```kotlin
fun hasPanels(activity: ComponentActivity): Boolean = false
fun showPanel(activity: ComponentActivity, view: View, panel: PanelPlace): AutoCloseable? = null
```

`view` is a part of the page, which Lynx's `transfer-view` element lays out and draws on its own.
Put it in a panel of `panel.width` by `panel.height` pixels, at `x`, `y`, `z` metres from the app's
panel (just right of it when `x` is null), and remove it when the handle closes. The module has
already given the view's window the activity's lifecycle, which Compose views look for.

## Testing

`bun run android --device <id>` with the gallery, whose XR page has test patterns for each projection
and stereo. The patterns say which eye is which, so a wrong stereo mode is easy to see.
