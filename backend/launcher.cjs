const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const bundledEntry = path.join(__dirname, 'server.mjs');
const sourceEntry = path.join(__dirname, 'src', 'server.js');
const entry = fs.existsSync(bundledEntry) ? bundledEntry : sourceEntry;
console.log(`WSS launcher cwd=${process.cwd()} entry=${entry} exists=${fs.existsSync(entry)}`);

import(pathToFileURL(entry).href).catch((error) => {
  console.error('WSS backend startup failed:', error);
  process.exit(1);
});
