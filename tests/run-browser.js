const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'china-deal-browser-'));
process.env.CHINA_DEAL_DATA_DIR = directory;
process.env.CHINA_DEAL_SKIP_ENV = '1';
delete process.env.CHINA_DEAL_DATABASE_URL;
delete process.env.CHINA_DEAL_ORIGIN;
const server = require('../server.js');
server.on('error', (error) => { console.error(error); process.exitCode = 1; });
server.listen(0, '127.0.0.1', () => {
  const baseURL = 'http://127.0.0.1:' + server.address().port;
  const runner = spawn(process.execPath, [require.resolve('@playwright/test/cli'), 'test', ...process.argv.slice(2)],
    { stdio: 'inherit', env: { ...process.env, TEST_BASE_URL: baseURL } });
  runner.on('error', (error) => { console.error(error); process.exitCode = 1; server.close(); });
  runner.on('exit', (code) => {
    process.exitCode = code ?? 1;
    server.close(() => fs.rmSync(directory, { recursive: true, force: true }));
  });
});
