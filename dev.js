const { spawn } = require('child_process');
const path = require('path');

const run = (name, script, cwd) => {
  const proc = spawn(process.execPath, script, {
    cwd: path.join(__dirname, cwd),
    stdio: 'inherit',
  });
  proc.on('exit', (code) => {
    if (code) console.log(`[${name}] exited with code ${code}`);
  });
  return proc;
};

const api = run('api', ['--watch', 'index.js'], 'api');
const web = run('web', ['../node_modules/next/dist/bin/next', 'dev', '--webpack', '-p', '3000'], 'web');

process.on('SIGINT', () => {
  api.kill();
  web.kill();
  process.exit();
});
