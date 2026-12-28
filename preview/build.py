"""Build a self-contained ZIP with the unchanged editor and optional local PWA."""

from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
PACKAGE = 'FigureLab-Preview'
OUTPUT = HERE.parent / 'artifacts' / (PACKAGE + '.zip')


def build():
    OUTPUT.parent.mkdir(exist_ok=True)
    with ZipFile(OUTPUT, 'w', compression=ZIP_DEFLATED) as archive:
        archive.write(HERE.parent / 'figure-editor.html', PACKAGE + '/figure-editor.html')
        for name in ('README.md', 'start.command', 'start.cmd', 'serve.py',
                     'install.js', 'worker.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'):
            archive.write(HERE / name, PACKAGE + '/' + name)
    print(OUTPUT)


if __name__ == '__main__':
    build()
