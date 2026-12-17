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
