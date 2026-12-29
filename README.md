# LazyFig

<img src="https://cdn.jsdelivr.net/gh/enigmaticsloth/LazyFig@638515dce60196f8b1eaa8987dbf65fdff5fc807/docs/lazyfig.png" width="268" height="88" alt="LazyFig's sleepy sloth and caramel wordmark">

**An offline editor for assembling scientific figures on macOS and Windows.**

**[Download LazyFig 1.2](https://github.com/enigmaticsloth/LazyFig/releases/tag/v1.2)** · [Mac app (Apple silicon and Intel)][mac-zip] · [Browser preview (Windows and macOS)][preview-zip]

[mac-zip]: https://github.com/enigmaticsloth/LazyFig/releases/download/v1.2/LazyFig-macOS-universal.zip
[preview-zip]: https://github.com/enigmaticsloth/LazyFig/releases/download/v1.2/LazyFig-Preview.zip

> Dear Adobe, I just wanted to move panel B two millimeters to the left.
> Why does finding the right tool feel like a semester-long course with monthly tuition?

If you've ever paid for a hundred features you'll never use and still had to
look up how to draw an arrow, welcome. LazyFig puts your plots, micrographs,
labels, and arrows on one canvas. The sloth works offline. It has no billing department.

## Cite LazyFig

If you use LazyFig to prepare figures for a paper, thesis, or poster,
**please cite LazyFig**. Your citation helps other researchers find the tool.

> [enigmaticsloth](https://github.com/enigmaticsloth). (2026). *LazyFig* [Computer software]. GitHub. <https://github.com/enigmaticsloth/LazyFig>

If LazyFig saved you time (or a subscription), [give it a ⭐ on GitHub](https://github.com/enigmaticsloth/LazyFig).

[Quick start](#quick-start) · [Import guide](#import-guide) · [Print and export](#print-and-export) · [Build and test](#build-and-test) · [License](#license)

## Tidal Drift

Watch a jellyfish take shape in 196 strokes. Group the strokes, pull a few
mesh pins, and the tentacles drift together. Every path stays editable.

<a href="https://raw.githubusercontent.com/enigmaticsloth/LazyFig/main/demo/LazyFig-Tidal-Drift-EN.mp4">
  <picture>
    <source media="(prefers-reduced-motion: no-preference)" type="image/webp" srcset="https://cdn.jsdelivr.net/gh/enigmaticsloth/LazyFig@638515dce60196f8b1eaa8987dbf65fdff5fc807/demo/Tidal-Drift-EN.webp">
    <img src="https://cdn.jsdelivr.net/gh/enigmaticsloth/LazyFig@638515dce60196f8b1eaa8987dbf65fdff5fc807/demo/Tidal-Drift-EN-cover.jpg" alt="English demo showing how to draw a jellyfish in LazyFig, group the strokes, and bend them with Mesh Warp">
  </picture>
</a>

**[Watch the English demo with sound](https://raw.githubusercontent.com/enigmaticsloth/LazyFig/main/demo/LazyFig-Tidal-Drift-EN.mp4)** (36 seconds, 1080p)
· [Download the editable project](https://raw.githubusercontent.com/enigmaticsloth/LazyFig/main/demo/Tidal-Drift-EN.sloth)
· [Explore the artwork](demo/)

## Quick start

- **Mac app (macOS 11 or later, Apple silicon and Intel).** [Download the Mac ZIP][mac-zip],
  unzip it, and drag `LazyFig.app` to Applications. Double-click the app to open it.
  The app has an ad hoc signature and is not notarized by Apple. If macOS blocks
  it, use the browser preview below.
- **Browser preview (Windows and macOS).** [Download LazyFig-Preview.zip][preview-zip],
  extract it, and open `figure-editor.html` in desktop Chrome or Edge.
  You can also open [`figure-editor.html`](figure-editor.html) directly from a
  local copy of this repository. Both options work offline without Python.

On first launch, choose **English** or **Traditional Chinese**. To switch later,
open **Settings** with the gear in the top right. The Mac app also has
**LazyFig → Settings…** (Command+,). The editor remembers your choice locally.
Switching languages leaves your projects, layer names and undo history intact.

1. **Choose the page first.** Use the first button next to the sloth to pick
   A4, A3, a journal column width, or custom dimensions in millimeters. Choose
   portrait or landscape. If you start by dropping an image onto the automatic
   blank canvas, the page takes that image's dimensions.
2. **Add the panels.** Drag in files or paste an image. Use `V` to move and
   resize objects. Align one object to the page or several to each other.
   Hold Option or Alt while dragging to suspend snapping.
3. **Add labels.** Press `T` and click empty space. To revise a label, click
   it with `T`, or double-click it with `V`. A single click with `V` selects
   the entire text box.
4. **Save the working file.** Save a `.sloth` project to keep every tab,
   layer, group, and original image editable.
5. **Export the figure.** Set the final print width and resolution. Check the
   resulting pixel dimensions before sending the exported file to a journal.

For a standalone window, follow the [desktop preview guide](preview/README.md).
For TIFF input or native Mac menus and file dialogs, use the [Mac app][mac-zip]
or [build it from source](#build-and-test).

## Everyday controls

| Action | macOS | Windows |
| --- | --- | --- |
| Settings | Command+, | Ctrl+, |
| Open a project | Command+O | Ctrl+O |
| Save to the current file | Command+S | Ctrl+S |
| Save As | Command+Shift+S | Ctrl+Shift+S |
| Group selected layers | Command+G | Ctrl+G |
| Ungroup | Command+Shift+G | Ctrl+Shift+G |
| Select or move | V | V |
| Add or edit text | T | T |
| Mesh warp | W | W |
| Edit a selected label | Enter | Enter |
| Add a line break while typing | Enter | Enter |
| Finish editing | Command+Enter | Ctrl+Enter |
| Cancel an edit | Esc | Esc |

Shift-click layer rows to select several objects. Group a plot with its panel
letter and scale bar to move, align, or reorder them together. Double-click a
folder name to rename it. Drag a layer onto the center of a folder header to
add it. Groups have one level. Grouping folders combines their members.

You can also crop a panel, trim the canvas, draw curves with editable nodes,
and add arrowheads to either end of a line. Background removal can target
only the color connected to the outer edge, leaving enclosed white areas
inside a plot intact.

## Import guide

| Input | What to expect |
| --- | --- |
| PNG, JPEG, WebP | Drop, paste, or import images. The editor keeps original pixels separately from display previews. |
| TIFF | Use the Mac app for TIFF originals. For Chrome or Edge, convert the input to lossless PNG first. TIFF export works in both editions. |
| PSD and PSB | Save with Maximize Compatibility enabled. Import the composite or split the file into layers. Simple, single-style type layers can become editable labels. |
| AI and PDF | The editor reads the first PDF-compatible page. Independent Acrobat layers can keep their names, stacking order, positions, and visibility. Compatible text can become editable even on some pages without layers. |
| Older projects | Open legacy JSON or `.figurelab.png` files and save a new `.sloth` copy. |

**If an Illustrator file arrives as one image**, save it with Create PDF
Compatible File enabled. If the layers are still missing, move the panels to
separate top-level layers and export a PDF with
[Create Acrobat Layers from Top-Level Layers](https://helpx.adobe.com/illustrator/desktop/save-and-export/export-files-to-different-formats/pdf-x-standards-compatibility-general-options.html).

Illustrator's private editing data and paths stay outside the importer's
scope. Artwork arrives as raster layers. Nested, interleaved, or partially
tagged artwork may need a composite. Text converted to outlines or pixels
stays graphical. Check substituted fonts, spacing, and line breaks before
publication. For complex typography, turn off editable text during import to
preserve its appearance.

### Warp lines, paths, and images with pins

Select a line, path, image, or group, then press **W** or choose **Mesh Warp**
below Crop on the left toolbar. You can also start with nothing selected and
pick a target on the canvas or in Layers.

To bend several strokes together, group them and select the folder in Layers.
Clicking a grouped line or path also targets the group's visible lines and
paths. Hidden layers, labels, images, and other shapes stay in place. To warp
only an image in the same group, click that image directly.

- Option-click on macOS or Alt-click on Windows to add a pin.
- Shift-click pins to select several, then drag one to move them together.
  The other pins hold their positions.
- Double-click a pin to remove it. Press Enter to apply or Esc to cancel.

**Lines and paths stay editable.** Applying a bend turns a straight line into
a path with editable nodes. Each stroke keeps its layer, name, style, and
arrowheads. Double-click a path with the selection tool to adjust individual
nodes. SVG export keeps the paths as vectors.

**For images, keep a copy of the original.** Applying an image warp uses a
working copy with a maximum long edge of 1,800 pixels. This limit applies
only to images. A single Undo reverses the entire warp, including a group
edit. Saved projects keep the result without the mesh pins.

## Save, recover, and share

A `.sloth` file contains a PNG preview of the active tab and the editable
data for **every open tab**, including hidden layers and original images.
Finder can show the preview after the Mac app registers the file type.
Resaving the project through an image editor can strip its editable data.

- **Save** updates the opened or last saved file in the Mac app and in
  browsers with write permission. Browsers without direct file access
  download a copy.
- **Save As** switches to the new file after a successful write. Canceling
  leaves the previous destination in place.
- **Merging projects, recovering a backup, or converting an older file**
  prompts for a new destination on the next save. This protects the originals.
- **Recovery** is manual. Each launch opens a blank page. Open Help at the
  right end of the toolbar and choose the recovery option. Backups are local
  to the app or browser profile. Save a project before switching devices,
  changing browsers, or clearing site data.

For a manuscript, share an export of the active tab. For a collaborator who
needs to edit the panels, send the project after checking the other tabs and
hidden layers.

## Print and export

A journal requesting **180 mm at 300 ppi** needs a figure **2,126 pixels
wide**. Enter the print width in millimeters and check the preview. The
default detail-preserving option can increase output resolution to retain
fine labels while keeping the physical width fixed. Automatic enlargement
is limited to 64 megapixels and 16,384 pixels per edge. Disable that option
when you need exactly 150, 300, 600, or 1,200 ppi.

| Format | Output |
| --- | --- |
| PNG | Lossless raster with pixel density and optional transparency |
| JPEG | Compressed raster with adjustable quality and JFIF density |
| TIFF | Deflate-compressed raster with horizontal and vertical resolution tags |
| PDF | One raster image on a page sized to the requested print dimensions |
| SVG | Vector annotations and embedded images with physical dimensions in millimeters |

## Build and test

The browser editor is a single source file. Both desktop editions use it.

### Native macOS app

Install Xcode or the Xcode Command Line Tools. From the repository root, run

```sh
mac-app/build.sh
open LazyFig.app
```

The script builds an ad hoc signed app with a Swift and WebKit shell. It
targets Apple silicon and adds Intel support when the toolchain can compile
both architectures. The build replaces the previous local `LazyFig.app`.
To inspect or rebuild a packaged copy, extract
`LazyFig.app/Contents/Resources/LazyFig-source.zip`. From the extracted
directory, run the same build command.

### macOS and Windows preview

With Python 3.8 or later, run

```sh
python3 preview/build.py
```

On Windows, use `py -3 preview/build.py`. Extract
`artifacts/LazyFig-Preview.zip` to run the portable editor or install the
offline web app. The [preview guide](preview/README.md) covers installation,
updates, and Chromium testing. The [test guide](tests/README.md) covers
WebKit, native saves, file compatibility, and benchmarks. The
[UX and performance review](UX-review.md) is available in Traditional Chinese.

## License

LazyFig is licensed under the [GNU Affero General Public License, version 3 only](LICENSE)
(`AGPL-3.0-only`). You can use it for personal, academic, or commercial work.

If you distribute a covered modified version, keep it under the AGPL and
provide the corresponding source as the license requires. If people interact
with your modified version over a network, prominently offer them its
corresponding source for free under
[Section 13](LICENSE#L540).

Using LazyFig to make a figure from your own material does not require you
to publish your data, manuscript, or artwork under the AGPL.

The embedded PDF.js library and worker retain their Apache 2.0 license.
See [third-party notices](THIRD_PARTY_NOTICES.md) for attribution and source links.
