import { defineConfig, devices } from '@playwright/test';
const port = 8431; // its own port, so the tests never use a server you already have open
export default defineConfig({
  testDir: 'e2e', timeout: process.env.CI ? 90_000 : 45_000, expect: { timeout: 10_000 }, fullyParallel: true, workers: process.env.CI ? 1 : 4, forbidOnly: !!process.env.CI, reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, viewport: { width: 1280, height: 800 }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: { command: `node serve.mjs ${port}`, url: `http://127.0.0.1:${port}/index.html`, stdout: 'ignore', stderr: 'ignore' },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'safari', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } }, // WebKit, the engine inside Safari
    { name: 'firefox', use: { browserName: 'firefox', channel: process.env.FIREFOX_APP ? 'moz-firefox' : undefined, launchOptions: process.env.CI ? { firefoxUserPrefs: { 'webgl.force-enabled': true } } : {}, viewport: { width: 1280, height: 800 } } }, // FIREFOX_APP=1 uses the Firefox you have, in a profile of its own
    { name: 'ipad', use: { ...devices['iPad (gen 7) landscape'] }, grep: /@touch/ }, // WebKit at iPad size with touch, not a real iPad
  ],
});
