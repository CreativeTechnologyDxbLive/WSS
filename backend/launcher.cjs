const fs = require('fs');
const path = require('path');

const entry = path.join(__dirname, 'src', 'server.js');
console.log(`WSS launcher cwd=${process.cwd()} entry=${entry} exists=${fs.existsSync(entry)}`);

import('./src/server.js').catch((error) => {
  console.error('WSS backend startup failed:', error);
  process.exit(1);
});
