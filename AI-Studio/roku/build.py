"""Build the sideload package served at /ava-roku.zip. Python standard library only."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
FILES = (
    'manifest', 'source/main.brs',
    'components/AvaDisplay.xml', 'components/AvaDisplay.brs',
    'components/DisplayLink.xml', 'components/DisplayLink.brs',
    'components/DisplayLayout.brs', 'components/DisplayProtocol.brs',
    'images/ava-hd.png', 'images/ava-fhd.png',
)


def package():
    out = BytesIO()
    with ZipFile(out, 'w') as archive:
        for name in FILES:
            path = ROOT / name
            if path.is_symlink() or not path.resolve().is_relative_to(ROOT):
                raise ValueError('Unexpected Roku source path.')
            data = path.read_bytes()
            if path.suffix != '.png':
                data = data.replace(b'\r\n', b'\n')
            entry = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED)
    with ZipFile(out) as archive:
        if archive.testzip() or tuple(archive.namelist()) != FILES:
            raise ValueError('Invalid Roku package.')
    return out.getvalue()


if __name__ == '__main__':
    target = ROOT.parent / 'ava-roku.zip'
    target.write_bytes(package())
    print(f'{target.name} verified, {len(FILES)} files, {target.stat().st_size:,} bytes')
