import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { stdin, stdout } from 'node:process';
import readline from 'node:readline/promises';

const terminal = readline.createInterface({ input: stdin, output: stdout });
const password = await terminal.question('设置管理密码：');
terminal.close();
if (password.length < 10) throw new Error('密码至少需要 10 个字符');
const salt = randomBytes(18).toString('base64url');
// Cloudflare Workers Web Crypto currently accepts at most 100,000 PBKDF2 iterations.
const iterations = 100000;
const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('base64url');
console.log(`pbkdf2$${iterations}$${salt}$${hash}`);
