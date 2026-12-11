// Usage: npm run hash-code -- <code>
// Prints the SHA-256 hex digest to store in the ACCESS_CODE_HASH repo secret.
import { createHash } from 'node:crypto';
const code = process.argv[2];
if (!code) { console.error('Usage: npm run hash-code -- <code>'); process.exit(1); }
console.log(createHash('sha256').update('l360:' + code).digest('hex'));
