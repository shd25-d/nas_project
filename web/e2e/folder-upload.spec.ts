import { test, expect } from '@playwright/test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function login(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByLabel('사용자 이름').fill('owner');
  await page.getByLabel('비밀번호', { exact: true }).fill('browser test password');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('heading', { name: '내 파일', exact: true })).toBeVisible();
}

test('folder picker preserves root, nested structure and duplicate basenames in the current folder', async ({ page }) => {
  const temporary = await mkdtemp(join(tmpdir(), 'moru-folder-'));
  const folder = join(temporary, '업로드 자료');
  try {
    await mkdir(join(folder, '하위', '깊이'), { recursive: true });
    await writeFile(join(folder, 'same.txt'), 'root contents');
    await writeFile(join(folder, '하위', 'same.txt'), 'nested contents');
    await writeFile(join(folder, '하위', '깊이', '한글.py'), 'print("구조 유지")');
    await login(page);
    const session = await (await page.request.get('/api/session')).json();
    await page.request.post('/api/folders', { headers: { 'X-CSRF-Token': session.csrf }, data: { path: '', name: '업로드 위치' } });
    await page.getByRole('button', { name: '새로고침' }).click();
    await page.getByRole('button', { name: '업로드 위치 열기' }).click();
    await page.getByRole('button', { name: '업로드', exact: true }).click();
    const chooserEvent = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '폴더 업로드', exact: true }).click();
    await (await chooserEvent).setFiles(folder);
    await expect(page.getByRole('region', { name: '업로드 상태' })).toContainText('업로드 자료/하위/깊이/한글.py');
    await expect(page.getByRole('region', { name: '업로드 상태' }).getByText('업로드 완료', { exact: true })).toHaveCount(3);
    for (const [relative, expected] of [['same.txt', 'root contents'], ['하위/same.txt', 'nested contents'], ['하위/깊이/한글.py', 'print("구조 유지")']]) {
      const response = await page.request.get('/api/content', { params: { path: `업로드 위치/업로드 자료/${relative}` } });
      expect(response.ok()).toBe(true);
      expect(await response.text()).toBe(expected);
    }
    expect((await page.request.get('/api/files')).ok()).toBe(true);
    await expect(page.getByRole('button', { name: '업로드 자료 열기' })).toBeVisible();
  } finally { await rm(temporary, { recursive: true, force: true }); }
});

test('folder upload merges directories, keeps existing files, and uploads remaining files', async ({ page }) => {
  const temporary = await mkdtemp(join(tmpdir(), 'moru-collision-'));
  const folder = join(temporary, '폴더 병합');
  try {
    await mkdir(join(folder, '하위'), { recursive: true });
    await writeFile(join(folder, 'keep.txt'), 'replacement');
    await writeFile(join(folder, '하위', 'new.txt'), 'new contents');
    await login(page);
    const session = await (await page.request.get('/api/session')).json();
    const headers = { 'X-CSRF-Token': session.csrf };
    await page.request.post('/api/folders', { headers, data: { path: '', name: '폴더 병합' } });
    await page.request.post('/api/upload', { params: { path: '폴더 병합', name: 'keep.txt' }, headers, data: 'original bytes' });
    await page.locator('input[aria-label="업로드할 폴더 선택"]').setInputFiles(folder);
    const status = page.getByRole('region', { name: '업로드 상태' });
    await expect(status).toContainText('같은 이름이 이미 있습니다');
    await expect(status.getByText('업로드 완료', { exact: true })).toHaveCount(1);
    expect(await (await page.request.get('/api/content', { params: { path: '폴더 병합/keep.txt' } })).text()).toBe('original bytes');
    expect(await (await page.request.get('/api/content', { params: { path: '폴더 병합/하위/new.txt' } })).text()).toBe('new contents');
  } finally { await rm(temporary, { recursive: true, force: true }); }
});

test('folder upload saves a database and four binary PNG files with spaces and underscores', async ({ page }) => {
  const temporary = await mkdtemp(join(tmpdir(), 'moru-png-'));
  const folder = join(temporary, 'PNG upload_check');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1kAAAAASUVORK5CYII=', 'base64');
  const files: [string, Buffer][] = [
    ['sample.db', Buffer.from('SQLite format 3\0')],
    ['image one.png', png], ['image_two.png', png],
    ['child images/image three.png', png], ['child images/image_four.png', png],
  ];
  try {
    await mkdir(join(folder, 'child images'), { recursive: true });
    for (const [relative, body] of files) await writeFile(join(folder, relative), body);
    await login(page);
    await page.getByLabel('업로드할 폴더 선택').setInputFiles(folder);
    await expect(page.getByRole('region', { name: '업로드 상태' }).getByText('업로드 완료', { exact: true })).toHaveCount(5);
    for (const [relative, body] of files) {
      const response = await page.request.get('/api/content', { params: { path: `PNG upload_check/${relative}` } });
      expect(response.status()).toBe(200);
      expect(await response.body()).toEqual(body);
    }
  } finally { await rm(temporary, { recursive: true, force: true }); }
});
