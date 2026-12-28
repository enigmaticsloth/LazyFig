# SPDX-License-Identifier: AGPL-3.0-only
"""Build a self-contained ZIP with the unchanged editor and optional local PWA."""

from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
PACKAGE = 'LazyFig-Preview'
OUTPUT = HERE.parent / 'artifacts' / (PACKAGE + '.zip')


def build():
    OUTPUT.parent.mkdir(exist_ok=True)
    with ZipFile(OUTPUT, 'w', compression=ZIP_DEFLATED) as archive:
        for name in ('figure-editor.html', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'LICENSES/Apache-2.0.txt'):
            archive.write(HERE.parent / name, PACKAGE + '/' + name)
        for name in ('README.md', 'start.command', 'start.cmd', 'serve.py',
                     'install.js', 'worker.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'):
            archive.write(HERE / name, PACKAGE + '/' + name)
    print(OUTPUT)


if __name__ == '__main__':
    build()
