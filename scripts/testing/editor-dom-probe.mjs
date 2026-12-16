import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const requireWeb = createRequire(path.resolve(scriptsDir, '..', 'web', 'package.json'));
const { chromium } = requireWeb('playwright');

const API = 'http://localhost:3001/api/v1';
const WEB = 'http://localhost:3000';
const email = process.env.P1_EMAIL;
const password = process.env.P1_PASSWORD || 'Phase1#Test123';

const login = await fetch(`${API}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
}).then((r) => r.json());
const token = login.accessToken;
const list = await fetch(`${API}/documents?limit=100`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
const doc = (list.data || []).find((d) => /Phase1 Editor/.test(d.name));
console.log('doc', doc?.id, doc?.name);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1680, height: 1050 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
await page.addInitScript(({ token, user }) => {
  localStorage.setItem('ad_access_token', token);
  localStorage.setItem('ad_refresh_token', token);
  localStorage.setItem('ad-auth', JSON.stringify({ state: { user, isAuthenticated: true }, version: 0 }));
}, { token, user: login.user });
await page.goto(`${WEB}/dashboard/documents/${doc.id}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForSelector('#superdoc-host .superdoc-page', { timeout: 90000 });
await page.waitForTimeout(2000);

const runs = page.locator('#superdoc-host .superdoc-text-run');
console.log('runs', await runs.count());
for (let i = 0; i < Math.min(8, await runs.count()); i++) {
  console.log(i, await runs.nth(i).textContent(), await runs.nth(i).isVisible());
}
const target = runs.filter({ hasText: 'FONT TEST ORIGINAL' }).first();
await target.click();
await page.waitForTimeout(400);
await page.keyboard.press('Home');
await page.keyboard.press('Shift+End');
await page.waitForTimeout(300);
console.log('selection', await page.evaluate(() => window.getSelection()?.toString()));
await page.selectOption('select[title*="Applies to selected text"]', 'Times New Roman');
await page.waitForTimeout(1200);
console.log('status', await page.evaluate(() => document.querySelector('.word-editor-statusbar')?.textContent));
const info = await page.evaluate(() => {
  const host = document.querySelector('#superdoc-host');
  const runs = [...host.querySelectorAll('.superdoc-text-run')].map((el) => ({
    text: (el.textContent || '').slice(0, 45),
    style: el.getAttribute('style'),
    parentStyle: el.parentElement?.getAttribute('style'),
    computed: getComputedStyle(el).fontFamily,
    html: el.outerHTML.slice(0, 200),
  }));
  const selection = window.getSelection();
  return { runs, selection: selection?.toString(), anchor: selection?.anchorNode?.parentElement?.outerHTML?.slice(0, 300) };
});
console.log(JSON.stringify(info, null, 2));
await browser.close();