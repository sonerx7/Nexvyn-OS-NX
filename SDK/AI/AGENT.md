# Start here with the Nexvyn OS SDK

Use this entry point to turn a request into a tested Nexvyn OS app, game or port. Paths starting with
`SDK/` refer to the exported SDK folder. In the source checkout, use `sdk/public/` for public tools,
guides and samples, `sdk/AI/` for AI maps and recipes, `sdk/SDK.md` for the script reference and
`sdk/native/` for the native kit sources.

## Runtime decision tree

Follow the first branch that fits the project. If a user requires an existing runtime, start by confirming
its bindings and host limits.

- **Existing C/C++ engine or a requirement for Vulkan, direct GL/GLES, real native workers, JIT or sparse VM?**
  Use a native C/C++ `.nxvmod`. Start with the [port recipe](recipes/port.md), the
  [native emulator port](recipes/emulator-port.md) for a guest machine, or the
  [3D recipe](recipes/3d-game.md) for a new game. Use the kit's OpenGL, Vulkan or SDL templates as the
  recipe specifies. For a native utility with its own GL context, use the Dear ImGui OS frame layer.
- **New 3D game that fits the host's scene and PBR API?** Start with Lua and `g3d` (NexGFX). Use the
  [3D recipe](recipes/3d-game.md) to decide whether a native renderer or a Vulkan backend is necessary.
- **New 2D game with a script-sized update and asset budget?** Use Lua and `gfx` or `nexvyn.game`.
  Follow the [2D recipe](recipes/2d-game.md). Use native when profiling shows a specific need.
- **HTTP, JSON, or a live network feed is central to the app?** Use JavaScript and NXUI.
  Follow the [networked app recipe](recipes/networked-app.md).
- **Python data processing or a Python standard-library dependency is central?** Use CPython
  (`"runtime": "python3"`) and NXUI. Follow [the Python language pack](languages/python.md) and the
  [productivity recipe](recipes/productivity-app.md). Check library availability and the host's launch mode first.
- **Already shipping an interpreted C, Java, Squirrel or PocketPy app?** Keep its compatible runtime unless
  the project calls for a port. Use the matching [C](languages/c.md), [Java](languages/java.md),
  [Squirrel](languages/squirrel.md) or [Python](languages/python.md) pack and the language template.
  TinyCC's `"c"` runtime and the AOT `"native"` runtime have different headers and build paths.
- **Everything else, including a small utility or productivity app?** Use Lua and NXUI.
  Follow the [productivity recipe](recipes/productivity-app.md) or [script app recipe](recipes/script-app.md).

`python SDK/Tools/nxv/nxv.py create "Name" --profile utility --recommend-only` prints the proposed
runtime, RAM budget and frame-rate target without creating a project. With `create`, use
`--runtime lua|js|python|native` as needed. `new <lang> <name>` creates from a language template
and supports the compatibility runtimes. Run `python tools/nxv_native doctor` from
`SDK/Languages/c/native-kit` before building native projects with devkitA64 and CMake.

## Build from the SDK

1. Check [capabilities and limits](CAPABILITIES.md), then read the chosen recipe and its linked sample. In the
   archive, script golden projects are under `SDK/AI/golden/` and native golden projects are under
   `SDK/Samples/c/golden/`. Both sets are under `sdk/public/` in the source checkout.
2. Find the API in the [keyword map](map/INDEX.md). In the archive, use `SDK/Guides/SCRIPT_API_COVERAGE.md`
   for script namespaces and `SDK/Guides/NATIVE_API_COVERAGE.md` for native functions. Each links to the
   relevant declaration or full contract. Start with the public index at `SDK/llms.txt` for the complete map.
3. Confirm the name, runtime, signature and compatibility floor before use. The script contract is
   `SDK/Reference/SDK.md`. The native headers are under
   `SDK/Languages/c/native-kit/sdk/native/include/nexvyn/`. Set manifest `minSdk` and, for native apps,
   `minNative` to the required floors. Query optional features and handle failure at creation time.
4. Build the whole bundle from the start. Include manifest, icon and matching localization keys and
   placeholders for `en tr de es fr ja ko zh`. Use OS tokens, controller focus and touch for shell-facing
   screens. Save at lifecycle boundaries, cancel pending work when needed and use the current content size.
   Native resize returning Busy keeps the old surface until a later successful retry.

## Check and deliver

Run the script commands from the directory containing `SDK/`:

```sh
python SDK/Tools/nxv/nxv.py check <bundle>
python SDK/Tools/nxv/nxv.py pack <bundle> -o <name>.nxvapp
```

Run the native commands from `SDK/Languages/c/native-kit`:

```sh
python tools/nxv_native build <project>
python tools/nxv_native check-win <project>/build/<name>.nxvmod
python tools/nxv_native check-design <project>
python tools/nxv_native package <project>
```

Use [CHECK.md](CHECK.md) and the [acceptance checklist](checklist.md) for runtime, layout, input and
performance evidence. Deliver source, package, controls and the exact checks and results. List cases that
still need interactive or device testing. For App Market submission, follow `SDK/Publishing/PUBLISHING.md`
and the [Store listing task](tasks/store-listing.md) for `store.json`, listing art and screenshots.
