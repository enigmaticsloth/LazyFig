# Testing LazyFig

Run these commands from the repository root in a graphical macOS session.
Install Xcode or the Xcode Command Line Tools for the Swift compiler and macOS
SDK. The WebKit tests use the same engine and TIFF decoder as the Mac app.
Each run opens its own window and uses temporary browser storage, leaving
your normal autosave untouched.

For the cross-platform ZIP, see the [Chromium smoke test](../preview/README.md#build-and-test-the-zip-from-source).
It runs independently of the Mac tests.

## Run the ten WebKit suites

Compile the runner and create the output directory.

```sh
swiftc -module-cache-path /tmp/lazyfig-swift-cache tests/webkit-runner.swift -o /tmp/lazyfig-webkit-runner
mkdir -p artifacts
```

These suites generate their own test data. The dash in the second argument
tells the runner to skip loading an external project.

```sh
(
  for suite in language project workspace render paper layer-import psd-text preview group-order vector-warp
  do
    /tmp/lazyfig-webkit-runner "$PWD/figure-editor.html" - "$PWD/tests/$suite-regression.js" "$PWD/artifacts" || exit 1
  done
)
```

Each run prints its checks and exits with a nonzero status on failure. The
loop stops at the first failing suite. To rerun one suite, use the command
inside the loop and replace `$suite` with a name from the table.

| Suite | What it checks |
| --- | --- |
| `language` | First launch, settings, persistence, bilingual controls and help, and preservation of edits and undo history |
| `project` | Opening and saving multiple tabs, original images, hidden layers, legacy JSON and `.figurelab.png` files, snapshot consistency, corruption handling, uncompressed storage, drops, Finder opens, and recovery after reload |
| `workspace` | Save destinations, cancellation, external changes, shortcuts, edits during a save, undo, and merged projects |
| `render` | Rotation, opacity, lines, arrows, paths, text, stacking, transparency, and imports over 5,000 pixels |
| `paper` | A4 in both orientations, fit on screen, first import, export dimensions, SVG physical size, and PDF page boxes at 300 ppi |
| `layer-import` | PDF-compatible AI and PDF samples with optional layers, stacking, transparency, text position and rotation, edits, reopening, and fallback behavior |
| `psd-text` | Editable and unsupported text styles in generated PSD and PSB files |
| `preview` | Canceling background removal and warp previews, ignoring stale updates, and matching reference masks |
| `group-order` | Group membership, stacking, visibility, duplication, alignment, distribution, undo, and reopening |
| `vector-warp` | Mesh Warp on individual lines and grouped paths, canvas and layer selection, mixed groups, hidden members, preview cancellation, SVG paths, undo, and reopening |

The `project` suite writes `artifacts/editable-project.sloth`. After macOS
registers LazyFig, select that file in Finder and press Space to check its
Quick Look preview. Git ignores the `artifacts` directory.

## Test native Mac saves

```sh
swiftc -module-cache-path /tmp/lazyfig-swift-cache -D NATIVE_SAVE_TEST mac-app/main.swift tests/native-save.swift -o /tmp/lazyfig-native-save
/tmp/lazyfig-native-save "$PWD/figure-editor.html"
```

This test opens a temporary `.sloth` through the app's file-open delegate,
uses Command+, to change the menu language in both directions, and sends
Command+Shift+S and Command+S through the AppKit menu. It intercepts
Save As before the native picker opens, saves twice to disk, reads back the
second edit, and checks that an external change blocks the next write.

## Measure performance

Use the compiled WebKit runner with the same machine, WebKit version, and
benchmark script for each revision.

```sh
/tmp/lazyfig-webkit-runner "$PWD/figure-editor.html" - "$PWD/tests/performance.js" "$PWD/artifacts"
```

The benchmark reports median times after a warm-up for synchronous SVG
updates, background masks, PNG conversion, and project encoding. SVG timings
exclude the time to display a frame. Encoding timings exclude disk writes.

## Run the optional large-project regression

This test requires a separate `Fig.1.json` fixture. The repository does not
include it. The test expects a 1,024-pixel-wide canvas at 300 ppi, editable
text, and high-resolution images that yield an export over 6,000 pixels wide
when preserving source detail. Replace the example project path with the
absolute path to the fixture.

```sh
/tmp/lazyfig-webkit-runner "$PWD/figure-editor.html" "/path/to/Fig.1.json" "$PWD/tests/editor-regression.js" "$PWD/artifacts"
```

The test checks PNG and TIFF decoding, spaces and input method composition,
undo, SVG node reuse while dragging, proportional resizing, export dimensions,
and autosave recovery. It writes `artifacts/Fig.1-high-resolution.png` and
`artifacts/Fig.1-high-resolution.tif`.
