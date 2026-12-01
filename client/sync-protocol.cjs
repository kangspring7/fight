const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../shared/protocol.ts'));
const destination = path.join(__dirname, 'assets/scripts/protocol.ts');
if (process.argv.includes('--check')) {
  if (!fs.existsSync(destination) || !source.equals(fs.readFileSync(destination))) {
    throw new Error('Shared protocol changed. Run npm run sync in client/.');
  }
} else {
  fs.writeFileSync(destination, source);
}
