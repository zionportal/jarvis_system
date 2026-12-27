"""Build the sideload package served at /ava-roku.zip. Python standard library only."""
import argparse
from http.client import HTTPException
from importlib.util import module_from_spec, spec_from_file_location
from io import BytesIO
import os
from pathlib import Path
import stat
from zipfile import BadZipFile, ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent

# The builder also runs via run_path(), outside the connector's import path.
_spec = spec_from_file_location('roku_package', ROOT.parent / 'bridge' / 'roku_package.py')
roku_package = module_from_spec(_spec)
_spec.loader.exec_module(roku_package)
FILES = roku_package.FILES
MAX_PACKAGE = roku_package.MAX_PACKAGE
release_version = roku_package.release_version
published_package = roku_package.published_package


def package():
    out = BytesIO()
    with ZipFile(out, 'w') as archive:
        for name in FILES:
            path = ROOT / name
            if path.is_symlink() or not path.resolve().is_relative_to(ROOT):
                raise ValueError('Unexpected Roku source path.')
            data = path.read_bytes()
            if path.suffix in ('.brs', '.xml') or name == 'manifest':
                data = data.replace(b'\r\n', b'\n')
            entry = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED)
    with ZipFile(out) as archive:
        if archive.testzip() or tuple(archive.namelist()) != FILES:
            raise ValueError('Invalid Roku package.')
    return out.getvalue()


def approved_path():
    local = Path(os.environ.get('LOCALAPPDATA', ''))
    if (not local.is_absolute() or local.anchor.startswith(('\\\\', '//')) or
            local != Path.home() / 'AppData' / 'Local'):
        raise ValueError('Stage updates under the current Windows profile in local app data.')
    folder = local / 'AI-Studio'
    for parent in (*reversed(folder.parents), folder):
        info = parent.lstat()
        if not stat.S_ISDIR(info.st_mode) or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise ValueError('Missing or redirected connector directory.')
    target = folder / 'roku-approved.zip'
    try:
        info = target.lstat()
    except FileNotFoundError:
        return target
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or
            getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise ValueError('Unexpected approved package path.')
    return target


def stage_update():
    target = approved_path()
    data = package()
    version = release_version(data)
    if published_package() != data:
        raise ValueError('Public Roku ZIP differs from this build. Nothing staged.')

    # Exclusive creation serializes version checks and replacement across release jobs.
    # Keep the temporary file on the same volume as the approved ZIP.
    pending = target.with_suffix('.zip.tmp')
    changed = True
    stream = pending.open('xb')
    try:
        with stream:
            if approved_path() != target:
                raise ValueError('Connector directory changed during validation.')
            if target.exists():
                with target.open('rb') as previous:
                    old = previous.read(MAX_PACKAGE + 1)
                changed = old != data
                if changed and release_version(old) >= version:
                    raise ValueError('Refusing to replace an equal or newer approved Roku release.')
            if changed:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
        if changed:
            os.replace(pending, target)
        else:
            pending.unlink()
    except BaseException:
        pending.unlink(missing_ok=True)
        raise
    return version, changed


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('--stage-update', action='store_true',
                        help='Stage an exact match of the published AVA Display ZIP for Jupiter.')
    if parser.parse_args(argv).stage_update:
        version, changed = stage_update()
        state = 'staged' if changed else 'already staged'
        print(f"AVA Display {'.'.join(map(str, version))} {state}. TV installation not requested.")
        return
    target = ROOT.parent / 'ava-roku.zip'
    target.write_bytes(package())
    print(f'{target.name} verified, {len(FILES)} files, {target.stat().st_size:,} bytes')


if __name__ == '__main__':
    try:
        main()
    except (OSError, HTTPException, BadZipFile, ValueError) as error:
        raise SystemExit(f'Roku build failed. {error}') from None
