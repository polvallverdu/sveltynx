"""Copies the Web Audio classes of react-native-audio-api (MIT) into src/web-audio, with the file
extensions that this repository's imports need. Run by sync-engine.sh."""
import os
import re
import shutil
import sys

source = os.path.join(sys.argv[1], "packages/react-native-audio-api/src")
target = os.path.join(os.path.dirname(__file__), "..", "src", "web-audio")
shutil.rmtree(target, ignore_errors=True)
for part in ["core", "errors", "events", "utils"]:
    shutil.copytree(os.path.join(source, part), os.path.join(target, part))
for part in ["types.ts", "jsi-interfaces.ts", "Audio/types.ts", "module/globals.d.ts"]:
    os.makedirs(os.path.dirname(os.path.join(target, part)), exist_ok=True)
    shutil.copy(os.path.join(source, part), os.path.join(target, part))
# What stands in for React Native: scripts/shims.
shims = os.path.join(os.path.dirname(__file__), "shims")
for folder, _, files in os.walk(shims):
    for name in files:
        relative = os.path.relpath(os.path.join(folder, name), shims)
        os.makedirs(os.path.dirname(os.path.join(target, relative)), exist_ok=True)
        shutil.copy(os.path.join(folder, name), os.path.join(target, relative))
# The players' types name React's ReactNode once.
audio_types = os.path.join(target, "Audio/types.ts")
text = open(audio_types).read().replace("import { ReactNode } from 'react';\n", "type ReactNode = unknown;\n")
open(audio_types, "w").write(text)

# Upstream's classes ask the engine for values right away, which costs a call through the bridge
# each time here (in React Native it is a direct call). These patches make them ask later, or not at all.
PATCHES = {
    "core/AudioNode.ts": [
        (
            "  readonly numberOfInputs: number;\n  readonly numberOfOutputs: number;\n",
            "  // Sveltynx: read when asked, so that making a node waits for nothing.\n"
            "  get numberOfInputs(): number {\n    return this.node.numberOfInputs;\n  }\n"
            "  get numberOfOutputs(): number {\n    return this.node.numberOfOutputs;\n  }\n",
        ),
        (
            "    this.numberOfInputs = this.node.numberOfInputs;\n    this.numberOfOutputs = this.node.numberOfOutputs;\n",
            "",
        ),
    ],
    "core/AudioParam.ts": [
        (
            "import type BaseAudioContext from './BaseAudioContext';\n",
            "import type BaseAudioContext from './BaseAudioContext';\nimport { seedParam } from '../../bridge';\n",
        ),
        (
            "  public readonly defaultValue: number;\n  public readonly minValue: number;\n  public readonly maxValue: number;\n",
            "  // Sveltynx: read when asked, and the engine sends the three together.\n"
            "  get defaultValue(): number {\n    return this.audioParam.defaultValue;\n  }\n"
            "  get minValue(): number {\n    return this.audioParam.minValue;\n  }\n"
            "  get maxValue(): number {\n    return this.audioParam.maxValue;\n  }\n"
            "  private hasCurve = false;\n",
        ),
        (
            "    this.value = audioParam.value;\n"
            "    this.defaultValue = audioParam.defaultValue;\n"
            "    this.minValue = audioParam.minValue;\n"
            "    this.maxValue = audioParam.maxValue;\n",
            "    // Sveltynx: what `this.value = audioParam.value` did, in the engine and with the next batch.\n"
            "    seedParam(audioParam, context.context);\n",
        ),
        (
            "  private checkCurveExclusion(eventData: AutomationEventData): void {\n",
            "  private checkCurveExclusion(eventData: AutomationEventData): void {\n"
            "    // Sveltynx: only a curve can clash with another event, so until there is one the\n"
            "    // engine is not asked.\n"
            "    if (eventData.type === AutomationEventType.SET_VALUE_CURVE) this.hasCurve = true;\n"
            "    else if (!this.hasCurve) return;\n",
        ),
    ],
}
for name, edits in PATCHES.items():
    path = os.path.join(target, name)
    text = open(path).read()
    for old, new in edits:
        if text.count(old) != 1:
            sys.exit(f"Upstream changed {name}: the patch for {old.strip()[:60]!r} no longer fits")
        text = text.replace(old, new)
    open(path, "w").write(text)

pattern = re.compile(r"""((?:from|import)\s*\(?\s*)(['"])(\.{1,2}(?:/[^'"]*)?)\2""")

for folder, _, files in os.walk(target):
    for name in files:
        if not name.endswith(".ts"):
            continue
        path = os.path.join(folder, name)
        text = open(path).read()

        def extend(match):
            spec = match.group(3)
            base = os.path.normpath(os.path.join(folder, spec))
            if os.path.isfile(base + ".ts"):
                spec += ".js"
            elif os.path.isfile(os.path.join(base, "index.ts")):
                spec += "/index.js"
            return match.group(1) + match.group(2) + spec + match.group(2)

        open(path, "w").write(pattern.sub(extend, text))
