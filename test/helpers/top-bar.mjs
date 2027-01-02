// Helper of the e2e scripts of the Dev Desk (T-0449): presses on the top bar by test id, for a Playwright page. Not a test: the CI glob is test/**/*.test.mjs.
//   theme(page, 'light' | 'dark')  reads data-theme, presses top-theme until it reads so (warm: one press gives light, a second gives dark)
//   flow(page, level)              opens the Flow menu of the bar and presses the row of the level; nothing when it is in force
//   ship(page, sub)                sub = 'deploy' | 'reports' | 'docs': the sub-tab itself when the strip is open, else Ship, then the sub-tab
const SUB = { deploy: '#depTab', reports: '#repTab', docs: '#docsTab' };
export const themeOf = (page) => page.evaluate(() => document.documentElement.dataset.theme);
export async function theme(page, want) {
  for (let i = 0; i < 3; i++) {
    const was = await themeOf(page); if (was === want) return want;
    await page.locator('[data-testid="top-theme"]').click();
    await page.waitForFunction((w) => document.documentElement.dataset.theme !== w, was);
  }
  if ((await themeOf(page)) !== want) throw new Error(`the theme is ${await themeOf(page)}, want ${want}`); return want;
}
export async function flow(page, level) {
  const btn = page.locator('[data-testid="top-flow"]'); if ((await btn.getAttribute('data-flow-now')) === level) return level;
  await btn.click(); const row = page.locator(`#flowMenu [data-flow="${level}"]`); await row.waitFor();
  await row.click(); await page.locator('#flowMenu').waitFor({ state: 'detached' });
  await page.waitForFunction((l) => document.querySelector('[data-testid="top-flow"]')?.getAttribute('data-flow-now') === l, level); return level;
}
export async function ship(page, sub) {
  const id = SUB[sub]; if (!id) throw new Error(`ship(): ${sub} is no sub-tab`);
  const strip = page.locator('#shipStrip'); if (await strip.isHidden()) await page.locator('[data-testid="ship-tab"]').click();
  await strip.waitFor({ state: 'visible' }); const t = page.locator(id); if ((await t.getAttribute('aria-selected')) !== 'true') await t.click();
  await page.waitForFunction((i) => document.querySelector(i)?.getAttribute('aria-selected') === 'true', id); return sub;
}
// Settings > Layout > "Reset layout of all pages" (T-0449 C6): opens Settings, presses the row, and goes back to the page it came from.
export async function resetLayout(page) {
  await page.locator('#setBtn').click(); const row = page.locator('[data-testid="set-layout-reset"]'); await row.waitFor(); await row.click(); await page.goBack();
}
