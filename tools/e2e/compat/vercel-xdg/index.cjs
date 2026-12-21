// @vercel/cli-config relies on the paths returned by xdg-app-paths 5.1.
const { homedir } = require('node:os');
const { delimiter, join } = require('node:path');
const xdg = require('xdg-modern');

module.exports = name => {
  // v8 interprets the last segment of com.vercel.cli as a file extension.
  const paths = xdg({ name, suffix: '.js' });
  if (process.platform !== 'win32') return paths;

  // Preserve the primary Windows profile. cli-config looks for xdg.data
  // separately as a legacy fallback after checking this directory.
  const env = process.env;
  return {
    cache: () => env.XDG_CACHE_HOME ? paths.cache()
      : join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), name, 'Cache'),
    dataDirs: () => [
      env.XDG_DATA_HOME ? paths.data()
        : join(env.APPDATA || join(homedir(), 'AppData', 'Roaming'), name, 'Data'),
      ...(env.XDG_DATA_DIRS ? env.XDG_DATA_DIRS.split(delimiter).map(dir => join(dir, name)) : []),
    ],
  };
};
