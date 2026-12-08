#!/usr/bin/env node
/**
 * Stops the dev server on a given port.
 *
 * The port is passed as an argument. The script finds the process LISTENING
 * on that port and terminates it. It refuses to act if the port is not
 * listening — a stop script that kills "whatever is on the port" would be
 * able to kill an unrelated project.
 */

'use strict';

const { execSync } = require('node:child_process');

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port <= 0) {
  console.error('usage: node scripts/stop.cjs <port>');
  process.exit(64);
}

function listeners() {
  const output = execSync('netstat -ano', { encoding: 'utf8' });
  const pids = new Set();
  for (const line of output.split('\n')) {
    if (!new RegExp(`^\\s*TCP\\s+\\S+:${port}\\s+\\S+\\s+LISTENING`).test(line)) continue;
    const pid = line.trim().split(/\s+/).pop();
    if (pid && pid !== '0') pids.add(pid);
  }
  return [...pids];
}

const pids = listeners();
if (pids.length === 0) {
  console.log(`nothing is listening on port ${port}`);
  process.exit(0);
}

for (const pid of pids) {
  try {
    execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
    console.log(`stopped pid ${pid} on port ${port}`);
  } catch {
    console.error(`could not stop pid ${pid}`);
    process.exit(1);
  }
}
