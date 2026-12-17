# Shared objects

A module can give JavaScript a native object, such as an open file, a player or a database, and
not only plain values. JavaScript holds it by a number. Its methods run in Kotlin or Swift, and it
can send events of its own. It is what Expo calls a `SharedObject`.

This belongs in the website's guide to native modules, under "Write one", once it is published.

## Declare a class

A module declares each class next to its functions. A method takes the object first, then the
arguments.

```kotlin
class Counter(var count: Int) : SharedObject() {
	fun add(by: Int): Int {
		count += by
		emit("change", count)
		return count
	}

	// JavaScript called release(), dropped the object, or the page is gone.
	override fun onRelease() {}
}

class CounterModule : Module() {
	init {
		sharedClass<Counter>("Counter") {
			constructor { args -> Counter(args.intOrNull(0) ?: 0) }
			function("add") { counter, args -> counter.add(args.int(0)) }
			asyncFunction("addLater") { counter, args -> delay(100); counter.count + args.int(0) }
			property("count", { it.count }) { counter, args -> counter.count = args.int(0) }
		}
		// A function of the module can take and give objects too.
		function("countOf") { args -> args.sharedObject<Counter>(0).count }
	}
}
```

```swift
final class Counter: SharedObject {
	var count: Int
	init(_ count: Int) {
		self.count = count
		super.init()
	}
	func add(_ by: Int) -> Int {
		count += by
		emit("change", count)
		return count
	}
	override func onRelease() {}
}

final class CounterModule: NativeModule {
	override func define() {
		sharedClass("Counter", Counter.self) { counter in
			counter.constructor { args in Counter(try args.intOrNil(0) ?? 0) }
			counter.function("add") { counter, args in counter.add(try args.int(0)) }
			counter.asyncFunction("addLater") { counter, args in
				try await Task.sleep(nanoseconds: 100_000_000)
				return try args.int(0) + (await MainActor.run { counter.count })
			}
			counter.property("count", get: { $0.count }) { counter, args in counter.count = try args.int(0) }
		}
	}
}
```

- `constructor` is what `new` does in JavaScript. Without it, only functions make objects.
- `function`s and properties run on the main thread, while the screen waits: keep them fast.
  `asyncFunction`s run away from it, several at once.
- Each name is one member in JavaScript, so a sync and an async version need two names, as Expo's
  `textSync` and `text`.
- Return an object from any function, in a list or a map too. JavaScript gets the same instance
  each time while it holds it. Take one with `args.sharedObject<Counter>(0)` or
  `try args.sharedObject(0, Counter.self)`. One that JavaScript released fails with
  `ERR_OBJECT_RELEASED`.
- `emit` tells only the listeners of that object, and does nothing without one. `onObserve` says
  when the first listener of an event comes and the last one goes, so the object can, for example,
  watch a file only while someone listens.
- A returned object's class is found by its type, so a module that returns a subclass needs no
  class of its own for it.

Nothing is found by reflection, so R8 needs no rules for it.

## Use it in JavaScript

```ts
import { nativeModule, objectState } from "sveltynx/module";

interface Members {
	count: number;
	add(by: number): number;
	addLater(by: number): Promise<number>;
}
export const Counter = nativeModule("Counter").class<Members, [start?: number]>("Counter");
export type Counter = InstanceType<typeof Counter>;

const counter = new Counter(5);
counter.add(1);
const subscription = counter.addListener<number>("change", (count) => console.log(count));
subscription.remove();
counter.release();
```

The class asks native code for its members the first time an object is made, and puts them on its
prototype. `Members` only describes them to TypeScript.

An object lives until `release()`, until the engine sees that nothing holds it (Android's PrimJS
frees it at once, with `FinalizationRegistry`), or until the page is gone. Leaving a route does not
release what a component still holds: release it in `onDestroy`, or let go of it.

For a value that a component shows, `objectState` reads it again on each event while an effect
reads it, and asks native code each time elsewhere:

```ts
const count = objectState(counter, "change", () => counter.count);
// In markup: {count.current}
```

On the website there is no native code: `new Counter()` throws `ERR_MODULE_MISSING`, so a module
with a website part keeps it in its own JavaScript, as `@sveltynx/file-system` does.

## How it works

Values carry an object as `{ "$object": 3 }`, and native code adds `"$class": "Module.Class"`, so
JavaScript knows which class to make. Every page has its own numbers (`SharedObjects` in
`SharedObject.kt` and `SharedObject.swift`), and releases what is left when it is gone. Events of
an object go to JavaScript as `@3.change`. `sharedObjectCount()` gives the number of objects that
JavaScript holds in all pages, for checks.
