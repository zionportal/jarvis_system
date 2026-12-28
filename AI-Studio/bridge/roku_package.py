"""Shared AVA Display ZIP metadata and public download for the builder and Jupiter."""
from http.client import HTTPSConnection
from io import BytesIO
import re
from zipfile import ZipFile

MAX_PACKAGE = 1024 * 1024
LEGACY_FILES = (
    'manifest', 'source/main.brs',
    'components/AvaDisplay.xml', 'components/AvaDisplay.brs',
    'components/DisplayLink.xml', 'components/DisplayLink.brs',
    'components/DisplayLayout.brs', 'components/DisplayProtocol.brs',
    'images/ava-hd.png', 'images/ava-fhd.png',
)
CAMPAIGN_FILES = LEGACY_FILES + ('images/campaign.jpg',)
FILES = CAMPAIGN_FILES + ('images/events.jpg', 'images/events-wide.jpg')


def release_version(data):
    """Inspect only the small manifest. Never extract or execute a staged archive."""
    if not 0 < len(data) <= MAX_PACKAGE:
        raise ValueError('Unexpected Roku package size.')
    with ZipFile(BytesIO(data)) as archive:
        names = sorted(archive.namelist())
        if (names not in (sorted(LEGACY_FILES), sorted(CAMPAIGN_FILES), sorted(FILES)) or
                archive.getinfo('manifest').file_size > 8192 or
                any(not 0 < item.file_size <= MAX_PACKAGE for item in archive.infolist())):
            raise ValueError('Unexpected Roku package contents.')
        fields = {}
        for line in archive.read('manifest').splitlines():
            if not line or line.startswith(b'#'):
                continue
            key, sep, value = line.partition(b'=')
            if not sep or key in fields or key.strip() != key:
                raise ValueError('Malformed Roku manifest.')
            fields[key] = value
    if fields.get(b'title') != b'AVA Display':
        raise ValueError('Expected an AVA Display release.')
    parts = [fields.get(key, b'') for key in (b'major_version', b'minor_version', b'build_version')]
    if not all(re.fullmatch(rb'[0-9]{1,8}', part) for part in parts):
        raise ValueError('Malformed Roku version.')
    version = tuple(map(int, parts))
    # Verify both sides of an upgrade against their exact package contents.
    expected = FILES if version >= (1, 0, 11) else CAMPAIGN_FILES if version >= (1, 0, 8) else LEGACY_FILES
    if names != sorted(expected):
        raise ValueError('Unexpected assets for this Roku version.')
    return version


def published_package():
    # A direct public GET. HTTPSConnection never follows redirects or loads a cookie jar.
    connection = HTTPSConnection('jupiter-voice-studio.vercel.app', timeout=20)
    try:
        connection.request('GET', '/ava-roku.zip', headers={'Cache-Control': 'no-cache'})
        response = connection.getresponse()
        expected = response.length
        if response.status != 200 or (expected is not None and expected > MAX_PACKAGE):
            raise ValueError('Unexpected response for the public Roku package.')
        data = response.read(MAX_PACKAGE + 1)
        if not 0 < len(data) <= MAX_PACKAGE or (expected is not None and len(data) != expected):
            raise ValueError('Unexpected public Roku package size.')
        return data
    finally:
        connection.close()
