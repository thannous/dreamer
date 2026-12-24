'use strict';
// Preloaded by CLI tests on Windows only (`node --require`). Windows cannot start a stub
// that begins with `#!`: run it through the interpreter that line names, as Unix does.
const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const spawnSync = childProcess.spawnSync;

function stubPath(command, env) {
  const folders = path.isAbsolute(command) ? [''] : (env.PATH ?? '').split(path.delimiter).filter(Boolean);
  return folders.map((folder) => path.join(folder, command)).find((file) => fs.existsSync(file));
}

childProcess.spawnSync = (command, args, options) => {
  const file = stubPath(command, options?.env ?? process.env);
  const shebang = file && /^#!.*?(node|sh)\r?\n/.exec(fs.readFileSync(file, 'latin1').slice(0, 100));
  if (!shebang) return spawnSync(command, args, options);
  return spawnSync(shebang[1] === 'node' ? process.execPath : 'sh', [file, ...args], options);
};
