from types import SimpleNamespace

import anyio
import pytest
from fastapi import HTTPException, Request

from server.config import Settings
from server.files import upload
from server.storage import Storage


class BodyRequested(Exception):
    """Stop before transferring a multi-gigabyte test body."""


def upload_request(tmp_path, monkeypatch, length):
    monkeypatch.delenv('NAS_MAX_UPLOAD_BYTES', raising=False)
    settings = Settings(files_dir=tmp_path / 'files', app_dir=tmp_path / 'app')
    storage = Storage(settings.files_dir)

    async def receive():
        raise BodyRequested

    request = Request({'type': 'http', 'method': 'POST', 'path': '/api/upload',
                       'headers': [(b'content-length', str(length).encode())],
                       'app': SimpleNamespace(state=SimpleNamespace(settings=settings, storage=storage))}, receive)
    return request, storage


@pytest.mark.parametrize('length', [10737418241, 21474836480])
def test_upload_accepts_declared_sizes_above_10gib_through_20gib(tmp_path, monkeypatch, length):
    # Exercise size preflight only: stop at the first body read rather than allocating 20 GiB.
    request, storage = upload_request(tmp_path, monkeypatch, length)
    with pytest.raises(BodyRequested):
        anyio.run(upload, request, 'large.mov')
    assert list((storage.root / '.nas-upload').iterdir()) == []
    assert not (storage.root / 'large.mov').exists()


def test_upload_rejects_more_than_20gib_before_reading_the_body(tmp_path, monkeypatch):
    request, storage = upload_request(tmp_path, monkeypatch, 21474836481)
    with pytest.raises(HTTPException) as error:
        anyio.run(upload, request, 'large.mov')
    assert error.value.status_code == 413
    assert not (storage.root / 'large.mov').exists()
