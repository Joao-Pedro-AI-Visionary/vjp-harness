#!/usr/bin/env node
/**
 * Falha se algum .ps1 do repo tiver byte nao-ASCII sem BOM UTF-8 (EF BB BF).
 * Windows PowerShell 5.1 le .ps1 sem BOM como ANSI e quebra aspas.
 * ASCII puro (sem BOM) e permitido.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(HERE, '..', '..');

function walk(dir, acc = []) {
  for (const n of fs.readdirSync(dir, { withFileTypes: true })) {
    if (n.name === '.git' || n.name === 'node_modules') continue;
    const p = path.join(dir, n.name);
    if (n.isDirectory()) walk(p, acc);
    else if (n.isFile() && n.name.toLowerCase().endsWith('.ps1')) acc.push(p);
  }
  return acc;
}

export function checkBuffer(buf) {
  const hasBom = buf.length >= 3 && buf[0] === BOM[0] && buf[1] === BOM[1] && buf[2] === BOM[2];
  const body = hasBom ? buf.subarray(3) : buf;
  let nonAscii = false;
  for (const b of body) {
    if (b > 127) { nonAscii = true; break; }
  }
  return { hasBom, nonAscii, ok: !nonAscii || hasBom };
}

const files = walk(ROOT);
const bad = [];
for (const f of files) {
  const r = checkBuffer(fs.readFileSync(f));
  if (!r.ok) bad.push(path.relative(ROOT, f));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (bad.length) {
    console.error('ps1 com caractere nao-ASCII sem BOM UTF-8:');
    for (const f of bad) console.error(`  ${f}`);
    process.exit(1);
  }
  console.log(`ok: ${files.length} arquivo(s) .ps1`);
}
