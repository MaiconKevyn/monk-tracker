'use strict';
const fs = require('node:fs/promises');
const MAX_IMPORT = 16 * 1024 * 1024;

async function readBackupFile(file) {
  const handle = await fs.open(file, 'r');
  try {
    const {size} = await handle.stat();
    if (size > MAX_IMPORT) return {tooLarge:true};
    // Bound the actual read too, even if the file changes after stat.
    const chunks = [];
    let length = 0;
    while (length <= MAX_IMPORT) {
      const buffer = Buffer.allocUnsafe(Math.min(256 * 1024, MAX_IMPORT - length + 1));
      const {bytesRead} = await handle.read(buffer, 0, buffer.length, null);
      if (!bytesRead) return Buffer.concat(chunks, length).toString('utf8');
      chunks.push(buffer.subarray(0,bytesRead));
      length += bytesRead;
    }
    return {tooLarge:true};
  } finally {
    await handle.close();
  }
}

module.exports = {readBackupFile, MAX_IMPORT};
