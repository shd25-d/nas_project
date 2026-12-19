import { test, expect, type Page } from '@playwright/test';

async function prepare(page: Page, folder: string) {
  await page.goto('/');
  await page.getByLabel('사용자 이름').fill('owner');
  await page.getByLabel('비밀번호', { exact: true }).fill('browser test password');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('heading', { name: '내 파일', exact: true })).toBeVisible();
  const session = await (await page.request.get('/api/session')).json();
  const headers = { 'X-CSRF-Token': session.csrf };
  expect((await page.request.post('/api/folders', { headers, data: { path: '', name: folder } })).ok()).toBe(true);
  const put = async (name: string, data: string | Buffer) => {
    const response = await page.request.post(`/api/upload?${new URLSearchParams({ path: folder, name })}`, { headers, data });
    expect(response.status()).toBe(201);
  };
  const open = async () => {
    await page.getByRole('button', { name: '새로고침' }).click();
    await page.getByRole('button', { name: `${folder} 열기`, exact: true }).click();
  };
  return { headers, put, open };
}

test('previous and next traverse only sibling files and include unsupported files', async ({ page }) => {
  const { headers, put, open } = await prepare(page, '뷰어 이동');
  await put('01.py', 'print("first file")');
  await put('02.bin', Buffer.from([0, 1, 2]));
  await put('03.txt', 'last file contents');
  await page.request.post('/api/folders', { headers, data: { path: '뷰어 이동', name: '01-하위 폴더' } });
  await open();
  await page.getByRole('button', { name: '01.py 열기', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('first file');
  await expect(dialog.getByRole('button', { name: '이전 파일', exact: true })).toBeDisabled();
  await expect(dialog.getByRole('navigation', { name: '같은 폴더 파일 이동' })).toContainText('1 / 3');
  await dialog.getByRole('button', { name: '다음 파일', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: '02.bin', exact: true })).toBeVisible();
  await expect(dialog).toContainText('미리보기를 지원하지 않는 파일');
  await dialog.getByRole('button', { name: '다음 파일', exact: true }).click();
  await expect(dialog).toContainText('last file contents');
  await expect(dialog).not.toContainText('first file');
  await expect(dialog.getByRole('button', { name: '다음 파일', exact: true })).toBeDisabled();
  const download = page.waitForEvent('download');
  await dialog.getByRole('link', { name: '원본 다운로드' }).click();
  expect((await download).suggestedFilename()).toBe('03.txt');
  await dialog.getByRole('button', { name: '이전 파일', exact: true }).click();
  await expect(dialog).toContainText('미리보기를 지원하지 않는 파일');
  await dialog.getByRole('button', { name: '이전 파일', exact: true }).click();
  await expect(dialog).toContainText('first file');
  await dialog.getByRole('button', { name: '미리보기 닫기' }).click();
  await expect(page.getByRole('button', { name: '01-하위 폴더 열기' })).toBeVisible();
});

test('mobile navigation follows current sort and includes files hidden by search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { put, open } = await prepare(page, '모바일 파일 이동');
  await put('large.txt', 'largest file text');
  await put('middle.bin', 'middle');
  await put('small.txt', 'end');
  await open();
  await page.getByLabel('정렬', { exact: true }).selectOption('size');
  await page.getByLabel('현재 폴더 검색').fill('large');
  await page.getByRole('button', { name: 'large.txt 열기' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('largest file text');
  await expect(dialog.getByRole('navigation')).toContainText('1 / 3');
  await dialog.getByRole('button', { name: '다음 파일', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'middle.bin', exact: true })).toBeVisible();
  await expect(dialog).toContainText('미리보기를 지원하지 않는 파일');
  await dialog.getByRole('button', { name: '다음 파일', exact: true }).click();
  await expect(dialog).toContainText('end');
  await expect(dialog.getByRole('button', { name: '다음 파일', exact: true })).toBeDisabled();
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: '../artifacts/mobile-viewer-navigation.png' });
});

test('media errors are cleared when moving to a valid image', async ({ page }) => {
  const { put, open } = await prepare(page, '이미지 파일 이동');
  const png = await (await page.request.get('/api/content?path=photo.png')).body();
  await put('01-broken.png', 'invalid image');
  await put('02-valid.png', png);
  await open();
  await page.getByRole('button', { name: '01-broken.png 열기' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('이 파일을 표시하지 못했습니다');
  await dialog.getByRole('button', { name: '다음 파일', exact: true }).click();
  await expect.poll(() => dialog.getByRole('img', { name: '02-valid.png' }).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
  await expect(dialog).not.toContainText('이 파일을 표시하지 못했습니다');
});

test('a single file has no previous or next sibling', async ({ page }) => {
  const { put, open } = await prepare(page, '단일 파일 이동');
  await put('only.bin', Buffer.from([0]));
  await open();
  await page.getByRole('button', { name: 'only.bin 열기' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('미리보기를 지원하지 않는 파일');
  await expect(dialog.getByRole('button', { name: '이전 파일', exact: true })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: '다음 파일', exact: true })).toBeDisabled();
  await expect(dialog.getByRole('navigation')).toContainText('1 / 1');
});

test('a delayed download error does not appear on the next file', async ({ page }) => {
  const { put, open } = await prepare(page, '다운로드 상태 이동');
  await put('01.txt', 'download source');
  await put('02.txt', 'next file');
  await open();
  await page.getByRole('button', { name: '01.txt 열기' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('download source');
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/session', async (route) => {
    await waiting;
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ detail: 'old download failed' }) });
  });
  const request = page.waitForRequest('**/api/session');
  await dialog.getByRole('link', { name: '원본 다운로드' }).click();
  await request;
  await dialog.getByRole('button', { name: '다음 파일', exact: true }).click();
  await expect(dialog).toContainText('next file');
  const response = page.waitForResponse('**/api/session');
  release();
  await (await response).finished();
  // Let the completed session response and its React update reach the page.
  await page.evaluate(async () => {
    await fetch('/api/health');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await page.unroute('**/api/session');
  const download = page.waitForEvent('download');
  await dialog.getByRole('link', { name: '원본 다운로드' }).click();
  expect((await download).suggestedFilename()).toBe('02.txt');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
});
