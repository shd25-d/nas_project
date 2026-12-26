import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('사용자 이름').fill('owner');
  await page.getByLabel('비밀번호', { exact: true }).fill('browser test password');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('heading', { name: '내 파일', exact: true })).toBeVisible();
}

test('uploaded H.264 MOV opens as a seekable video', async ({ page }) => {
  await login(page);
  const buffer = await readFile(new URL('../../tests/fixtures/sample.mov', import.meta.url));
  await page.getByLabel('업로드할 파일 선택').setInputFiles({ name: 'clip.MOV', mimeType: 'video/quicktime', buffer });
  await page.getByRole('button', { name: 'clip.MOV 열기' }).click();
  const video = page.getByRole('dialog').locator('video');
  await expect(video).toBeVisible();
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(2);
  expect(await video.evaluate((element: HTMLVideoElement) => element.videoWidth)).toBe(160);
  expect(await video.evaluate((element: HTMLVideoElement) => element.duration)).toBeGreaterThan(1);
  await video.evaluate((element: HTMLVideoElement) => new Promise<void>((resolve, reject) => {
    element.addEventListener('seeked', () => resolve(), { once: true });
    element.addEventListener('error', () => reject(new Error('MOV seek failed')), { once: true });
    element.currentTime = 0.8;
  }));
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThanOrEqual(0.7);
  await video.evaluate(async (element: HTMLVideoElement) => { element.muted = true; await element.play(); });
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.9);
  await video.evaluate((element: HTMLVideoElement) => element.pause());
});

test('an unreadable MOV shows an error and can move to the next valid MOV', async ({ page }) => {
  await login(page);
  const buffer = await readFile(new URL('../../tests/fixtures/sample.mov', import.meta.url));
  await page.getByLabel('업로드할 파일 선택').setInputFiles([
    { name: 'mov-01-unreadable.mov', mimeType: 'video/quicktime', buffer: Buffer.from('invalid movie data') },
    { name: 'mov-02-valid.mov', mimeType: 'video/quicktime', buffer },
  ]);
  await expect(page.getByRole('button', { name: 'mov-02-valid.mov 열기' })).toBeVisible();
  await page.getByRole('button', { name: 'mov-01-unreadable.mov 열기' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('이 파일을 표시하지 못했습니다');
  await expect(dialog).toContainText('브라우저가 지원하지 않는 형식이나 코덱');
  await expect(dialog.getByRole('link', { name: '원본 다운로드' })).toBeVisible();
  await dialog.getByRole('button', { name: '다음 파일', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'mov-02-valid.mov', exact: true })).toBeVisible();
  await expect.poll(() => dialog.locator('video').evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(2);
  await expect(dialog).not.toContainText('이 파일을 표시하지 못했습니다');
});
