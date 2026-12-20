// @vercel/cli-exec 2 calls the CommonJS function and passes AbortSignal as "signal".
// Execa 10 exposes a named export and calls that option "cancelSignal".
const { execa } = require('execa-modern');

module.exports = (file, args, { signal, ...options } = {}) =>
  execa(file, args, signal ? { ...options, cancelSignal: signal } : options);
