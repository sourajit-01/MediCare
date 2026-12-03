import { spawn } from 'node:child_process';
import { once } from 'node:events';

const url = 'http://127.0.0.1:3001';
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function ready() {
  try {
    const [page, config] = await Promise.all(['/', '/api/config'].map((path) =>
      fetch(url + path, { signal: AbortSignal.timeout(1200) })
    ));
    return page.ok && config.ok && (await page.text()).includes('MediCare AI') && (await config.json()).demo === true;
  } catch { return false; }
}

async function openBrowser() {
  if (process.env.MEDICARE_SKIP_BROWSER === 'true') return;
  const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore', windowsHide: true });
  try {
    const [code] = await once(browser, 'exit');
    if (code !== 0) console.log('Open ' + url + ' in your browser.');
  } catch { console.log('Open ' + url + ' in your browser.'); }
}

async function run() {
  if (await ready()) {
    console.log('MediCare AI is already running at ' + url);
    await openBrowser();
    return;
  }

  const server = spawn(process.execPath, ['scripts/demo.js'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '3001', PUBLIC_ORIGIN: url },
    stdio: 'inherit'
  });
  let stopped = false;
  const exit = once(server, 'exit').then(([code]) => {
    stopped = true;
    return code;
  });
  process.once('SIGINT', () => server.kill());
  process.once('SIGTERM', () => server.kill());
  const deadline = Date.now() + 25000;
  while (!stopped && Date.now() < deadline) {
    if (await ready()) {
      console.log('MediCare AI is ready at ' + url + '. Leave this window open while using it.');
      await openBrowser();
      process.exitCode = (await exit) ?? 0;
      return;
    }
    await delay(350);
  }
  if (!stopped) server.kill();
  throw new Error('The demo did not respond at ' + url + '. Check the server output above.');
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
