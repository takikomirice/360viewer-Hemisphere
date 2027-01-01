const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');

test('harness serves both storage modes and returns its own base URL', async ({ page, baseURL }) => {
  const harness = await startHarnessServer();
  try {
    expect(harness.url).toBe(baseURL);
    expect(harness.server.address().port).toBe(Number(process.env.UI_HARNESS_PORT || 4173));
    for (const mode of ['folder', 'single']) {
      const response = await page.goto('/?mode=public&storageMode=' + mode);
      expect((await response.serverAddr()).port).toBe(harness.server.address().port);
      const execUrl = await page.evaluate(() => new Promise((resolve, reject) => {
        google.script.run.withSuccessHandler(config => resolve(config.execUrl))
          .withFailureHandler(reject).getConfig('public');
      }));
      expect(execUrl).toBe(baseURL + '/');
    }
  } finally {
    await harness.close();
  }
});
