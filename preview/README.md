# LazyFig Preview for macOS and Windows

Extract `LazyFig-Preview.zip` and open `figure-editor.html` in desktop Chrome or
Edge. You can edit offline immediately. This mode requires no installation or
Python. Keep the folder together if you plan to install the app later.

## Choose a language

The first time you open LazyFig, choose **English** or **繁體中文** (Traditional
Chinese). To switch later, click the gear next to Help and choose a language
in **Settings** (設定). The interface changes immediately. Your text, filenames
and layer names stay as you entered them.

The browser remembers your choice separately for the HTML file and the
installed preview. You may see the chooser again if you clear browser data
or switch browsers.

## Open and save projects

| Action | macOS | Windows |
| --- | --- | --- |
| Open a project | Command+O | Ctrl+O |
| Save | Command+S | Ctrl+S |
| Save As | Command+Shift+S | Ctrl+Shift+S |

The first save of a new project asks for a location. Later saves update the
same `.sloth` file. Save As changes the destination only after a successful
write. The browser may ask for permission to write to a file. Browsers without
direct file access download a copy.

Save a `.sloth` file before switching devices, browsers, or editions of LazyFig.
Each environment keeps its own automatic backup. Clearing site data removes
that backup and can also remove the offline app files.

Chrome and Edge lack built-in [TIFF decoding](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types#tiff_tagged_image_file_format).
Use the native Mac app for projects that already contain TIFF originals.
For new imports, convert TIFF images to lossless PNG first. TIFF export works
in the preview.

## Install as a desktop app

Installation and updates require Python 3.8 or later and desktop Chrome or Edge.
The launcher serves only the app files on this computer at `127.0.0.1:47831`.
The browser reads and writes your projects directly.

1. In the extracted folder, double-click `start.command` on macOS or
   `start.cmd` on Windows. From a terminal in that folder, you can also run
   `python3 serve.py` on macOS or `py -3 serve.py` on Windows.
2. If the page opens in another browser, open
   [LazyFig on this computer](http://127.0.0.1:47831/) in Chrome or Edge.
   Choose your language and wait for **Ready offline** (離線就緒).
   Select **Install LazyFig** (安裝 LazyFig) or use the browser's installation menu.
3. Once installation and offline setup finish, press Ctrl+C in the launcher
   terminal. Open LazyFig from your applications list to work offline.
   If offline setup fails, keep the launcher running while you work.

Opening `.sloth` files from Finder or File Explorer depends on your system's
file associations. You can always open a project from inside LazyFig.

To update, save your work, close all preview windows and tabs, and stop the
old launcher. Extract the new ZIP and start its launcher. When the browser
reports an update is ready, close all preview windows and tabs again, then
reopen LazyFig. Run the launcher again if you clear site data.

## Build and test the ZIP from source

From the repository root, run `python3 preview/build.py`. It writes
`artifacts/LazyFig-Preview.zip` using only the Python standard library.
The extracted folder includes `LICENSE`, `THIRD_PARTY_NOTICES.md`, and
`LICENSES/Apache-2.0.txt`.

The optional smoke test requires Python Playwright and Chromium. In a Python
virtual environment, run the following commands from the repository root.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 -B preview/smoke.py
```

To use an existing Chromium executable, skip the browser installation and
append `--executable /path/to/chromium` to the last command.

The test extracts the ZIP into a temporary folder and checks language selection
and persistence for both launch modes. It exercises text editing, layer groups,
mesh pins and installability, then reloads offline after stopping the server.
It simulates file launches and picker choices, then writes and reads
two projects in isolated browser storage. Before release, verify installation,
file associations, and file permissions on both macOS and Windows.
