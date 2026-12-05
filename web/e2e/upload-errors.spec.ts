import { test, expect } from '@playwright/test';

async function login(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByLabel('사용자 이름').fill('owner');
  await page.getByLabel('비밀번호', { exact: true }).fill('browser test password');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('heading', { name: '내 파일', exact: true })).toBeVisible();
}

for (const [status, contentType, body] of [
  [413, 'text/html', '<html><body>Request Entity Too Large</body></html>'],
  [500, 'text/plain', 'Internal Server Error'],
] as const) {
  test(`upload failure exposes HTTP ${status} when response is not JSON`, async ({ page }) => {
    await login(page);
    // A proxy or unhandled server error may return a non-JSON response.
    await page.route('**/api/upload?*', (route) => route.fulfill({ status, contentType, body }));
    await page.getByLabel('업로드할 파일 선택').setInputFiles({ name: 'image with_spaces.png', mimeType: 'image/png', buffer: Buffer.from('PNG fixture') });
    const result = page.getByRole('region', { name: '업로드 상태' });
    await expect(result).toContainText(`HTTP ${status}`);
    await expect(result).not.toContainText('<html>');
  });
}

test('upload failure preserves server detail and includes HTTP status', async ({ page }) => {
  await login(page);
  await page.getByLabel('업로드할 파일 선택').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('replacement') });
  const result = page.getByRole('region', { name: '업로드 상태' });
  await expect(result).toContainText('같은 이름이 이미 있습니다');
  await expect(result).toContainText('HTTP 409');
  const content = await page.request.get('/api/content?path=photo.png');
  expect((await content.body()).subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
});
