#!/usr/bin/env node
/**
 * Sobe um servidor MCP publicado no npm com a versão pinada: node npx-mcp.mjs <pacote@versão> [args].
 * Existe porque no Windows "npx" é npx.cmd e não sobe sem shell; assim o mesmo .mcp.json
 * serve em Windows, macOS e Linux. stdio herdado: o protocolo MCP passa direto.
 */
import { spawn } from 'child_process';

const [pkg, ...args] = process.argv.slice(2);
if (!pkg || !/^(@[^@\s/]+\/)?[^@\s]+@\d+\.\d+\.\d+(-[\w.]+)?$/.test(pkg)) {
  process.stderr.write('npx-mcp: informe pacote@versão exata (nada de @latest)\n');
  process.exit(2);
}
const filho = spawn('npx', ['-y', pkg, ...args], { stdio: 'inherit', shell: process.platform === 'win32' });
filho.on('exit', (code, sinal) => process.exit(sinal ? 1 : code ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => filho.kill(s));
