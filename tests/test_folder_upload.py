import concurrent.futures

import pytest

from tests.test_files import upload


def test_ensure_directory_creates_nested_unicode_paths_idempotently(signed, settings):
    response = signed.post('/api/folders/ensure', json={'path': '자료/하위/깊은 폴더'})
    assert response.status_code == 200, response.text
    assert (settings.files_dir / '자료' / '하위' / '깊은 폴더').is_dir()
    (settings.files_dir / '자료' / 'keep.txt').write_bytes(b'original')
    assert signed.post('/api/folders/ensure', json={'path': '자료/하위/깊은 폴더'}).status_code == 200
    assert (settings.files_dir / '자료' / 'keep.txt').read_bytes() == b'original'
    assert upload(signed, 'code.py', b'print(1)', '자료/하위/깊은 폴더').status_code == 201
    assert signed.get('/api/content', params={'path': '자료/하위/깊은 폴더/code.py'}).content == b'print(1)'


def test_ensure_directory_requires_auth_and_csrf(client, signed):
    signed.headers.pop('X-CSRF-Token')
    assert signed.post('/api/folders/ensure', json={'path': 'blocked'}).status_code == 403
    signed.cookies.clear()
    assert client.post('/api/folders/ensure', json={'path': 'blocked'}).status_code == 401


@pytest.mark.parametrize('path', ['../outside', '/absolute', 'a/../outside', 'a//b', 'a\\b', 'a/.nas-upload/b', 'a/\u0001bad'])
def test_ensure_directory_rejects_unsafe_path_before_any_creation(signed, settings, path):
    result = signed.post('/api/folders/ensure', json={'path': path})
    assert result.status_code == 400
    assert not (settings.files_dir / 'a').exists()


def test_ensure_directory_never_replaces_files_or_follows_links(signed, settings, tmp_path):
    outside = tmp_path / 'outside'
    outside.mkdir()
    (settings.files_dir / 'link').symlink_to(outside, target_is_directory=True)
    (settings.files_dir / 'file').write_bytes(b'keep')
    assert signed.post('/api/folders/ensure', json={'path': 'link/escape'}).status_code in (400, 409)
    assert signed.post('/api/folders/ensure', json={'path': 'file/child'}).status_code == 409
    assert not (outside / 'escape').exists()
    assert (settings.files_dir / 'file').read_bytes() == b'keep'


def test_concurrent_directory_preparation_is_safe(signed, settings):
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda _: signed.post('/api/folders/ensure', json={'path': 'same/nested'}), range(2)))
    assert [response.status_code for response in results] == [200, 200]
    assert (settings.files_dir / 'same' / 'nested').is_dir()
