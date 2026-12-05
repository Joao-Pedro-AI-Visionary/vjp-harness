#!/usr/bin/env node
/**
 * instalar.mjs — V-JP Harness em qualquer CLI de IA, com um comando (Windows, macOS, Linux).
 *
 *   git clone https://github.com/Joao-Pedro-AI-Visionary/vjp-harness && cd vjp-harness
 *   node instalar.mjs              # instala
 *   node instalar.mjs --dry-run    # só mostra o plano
 *   node instalar.mjs --check      # confere se está tudo em dia (sai 1 se não)
 *   node instalar.mjs --privado <usuario@host:/caminho.git>   # também o plugin privado, por SSH
 *
 * O que faz, por CLI detectada (pasta de config existente):
 *   regras + skills  sync-rules --global --skip-claude   Codex, Gemini/AGY, opencode, mimo, kilo, qwen
 *   MCPs pinados     mcp-sync                            Codex, Gemini, qwen, Cursor, opencode, mimo, kilo
 *   skills terceiros skills-terceiros (commit fixado)    HyperFrames, ui-ux-pro-max, impeccable
 *   Claude Code      plugin vjp-harness@vjp              regras, skills, agentes, hooks e MCPs num pacote só
 *   (opcional)       plugin vjp-privado                  skills privadas, só por SSH
 * Nada aqui grava chave, sobrescreve servidor MCP da pessoa ou cria pasta de CLI que ela não usa.
 * Saída: 0 ok · 1 algo faltando (--check) ou falhou · 2 erro de uso.         — João Pedro (V-JP)
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TOOLS = path.join(ROOT, 'template', 'tools');
const PLUGIN = 'vjp-harness@vjp';
const PRIVADO = 'vjp-privado@vjp-privado';

// CLI → pasta de config (o que os sincronizadores olham) e binário (só para avisar "abra uma vez").
export const CLIS = [
  { nome: 'Claude Code', dir: '.claude', bin: 'claude' },
  { nome: 'Codex', dir: '.codex', bin: 'codex' },
  { nome: 'Gemini CLI / Antigravity', dir: '.gemini', bin: 'gemini' },
  { nome: 'Cursor', dir: '.cursor', bin: 'cursor-agent' },
  { nome: 'opencode', dir: '.config/opencode', bin: 'opencode' },
  { nome: 'MiMo Code', dir: '.config/mimocode', bin: 'mimo' },
  { nome: 'Kilo', dir: '.config/kilo', bin: 'kilo' },
  { nome: 'Qwen Code', dir: '.qwen', bin: 'qwen' },
];

const VERSAO = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();

// Versão de um plugin instalado segundo "claude plugin list" (bloco "❯ nome@mkt" + "Version: x").
function instalada(plugin = PLUGIN) {
  const r = spawnSync('claude plugin list', { encoding: 'utf8', shell: true });
  const m = (r.stdout || '').match(new RegExp(`${plugin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n\\s*Version:\\s*(\\S+)`));
  return m ? m[1] : null;
}

const temBin = (bin) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore' }).status === 0;

export function detectar(home, existeBin = temBin) {
  return CLIS.map((c) => ({ ...c, config: fs.existsSync(path.join(home, c.dir)), bin: existeBin(c.bin) }));
}

// No Windows o claude do npm é claude.cmd e só sobe com shell; aí a linha vai montada e citada.
function rodar(cmd, args, { mostrar = true } = {}) {
  const shell = process.platform === 'win32' && cmd !== process.execPath;
  const r = shell
    ? spawnSync([cmd, ...args.map((a) => `"${String(a).replace(/"/g, '""')}"`)].join(' '), { encoding: 'utf8', shell: true })
    : spawnSync(cmd, args, { encoding: 'utf8' });
  if (mostrar) process.stdout.write((r.stdout || '') + (r.stderr || ''));
  return r.status ?? 1;
}

function main(argv = process.argv.slice(2)) {
  const dry = argv.includes('--dry-run');
  const check = argv.includes('--check');
  const iPriv = argv.indexOf('--privado');
  const privado = iPriv >= 0 ? argv[iPriv + 1] : null;
  if (iPriv >= 0 && !/^[^\s@]+@[^\s:]+:\S+\.git$/.test(privado || '')) { console.error('instalar: --privado exige usuario@host:/caminho.git (o Claude Code não aceita ssh://)'); return 2; }
  const desconhecida = argv.find((a, i) => !['--dry-run', '--check', '--privado'].includes(a) && !(iPriv >= 0 && i === iPriv + 1));
  if (desconhecida) { console.error(`instalar: opção desconhecida ${desconhecida}`); return 2; }
  if (Number(process.versions.node.split('.')[0]) < 18) { console.error('instalar: precisa de Node >= 18'); return 2; }

  const home = os.homedir();
  const clis = detectar(home);
  console.log('V-JP Harness — CLIs nesta máquina:');
  for (const c of clis) {
    const estado = c.config ? 'ok' : c.bin ? 'instalada, mas sem config: abra uma vez e rode de novo' : '—';
    console.log(`  ${c.nome.padEnd(26)} ${estado}`);
  }
  let falhas = 0;

  console.log('\n[1/4] Regras e skills (todas as CLIs menos o Claude Code)');
  falhas += rodar(process.execPath, [path.join(TOOLS, 'sync-rules.js'), '--global', '--skip-claude', '--only-installed', '--quiet', ...(dry ? ['--list'] : check ? ['--check'] : [])]) ? 1 : 0;

  console.log('\n[2/4] MCPs pinados');
  if (dry) console.log(`  lista: ${path.join('template', 'config', 'mcp-global.json')} (rode --check para ver o que falta)`);
  else falhas += rodar(process.execPath, [path.join(TOOLS, 'mcp-sync.js'), ...(check ? ['--check'] : [])]) ? 1 : 0;

  console.log('\n[3/4] Skills de terceiros (commit fixado)');
  if (dry) console.log(`  lista: ${path.join('template', 'config', 'skills-terceiros.json')}`);
  else falhas += rodar(process.execPath, [path.join(TOOLS, 'skills-terceiros.js'), '--quiet', ...(check ? ['--check'] : [])]) ? 1 : 0;

  console.log('\n[4/4] Claude Code: plugin');
  const claude = clis.find((c) => c.bin === true && c.nome === 'Claude Code');
  if (!claude) console.log('  Claude Code não encontrado: pulado.');
  else if (dry) console.log(`  claude plugin marketplace add "${ROOT}" && claude plugin install ${PLUGIN}`);
  else if (check) {
    const versao = instalada();
    const ok = versao === VERSAO;
    console.log(ok ? `  ✔ ${PLUGIN} ${versao}` : `  ✗ ${PLUGIN} ${versao ? `${versao}, o repo está em ${VERSAO}: rode node instalar.mjs` : 'ausente'}`);
    falhas += ok ? 0 : 1;
  } else {
    // add falha se o marketplace já existe: aí basta atualizar.
    falhas += rodar('claude', ['plugin', 'marketplace', 'add', ROOT]) && rodar('claude', ['plugin', 'marketplace', 'update', 'vjp']) ? 1 : 0;
    // install não troca versão de plugin já instalado; update sim.
    falhas += rodar('claude', ['plugin', instalada() ? 'update' : 'install', PLUGIN]) ? 1 : 0;
  }

  if (privado && claude) {
    console.log('\n[+] Plugin privado (SSH)');
    if (dry) console.log(`  claude plugin marketplace add "${privado}" && claude plugin install ${PRIVADO}`);
    else if (check) {
      const v = instalada(PRIVADO);
      console.log(v ? `  ✔ ${PRIVADO} ${v}` : `  ✗ ${PRIVADO} ausente`);
      falhas += v ? 0 : 1;
    } else if (spawnSync('git', ['ls-remote', '--exit-code', privado, 'HEAD'], { stdio: 'ignore', timeout: 60000 }).status !== 0) {
      // Máquina nova: chave SSH ausente ou servidor fora do known_hosts. Conectar uma vez confere a impressão digital.
      const host = privado.split(':')[0];
      console.log(`  ✗ sem acesso SSH a ${host}. Coloque a chave em ~/.ssh, conecte uma vez com: ssh ${host}`);
      console.log('    (confira a impressão digital do servidor) e rode o instalador de novo.');
      falhas += 1;
    } else {
      falhas += rodar('claude', ['plugin', 'marketplace', 'add', privado]) && rodar('claude', ['plugin', 'marketplace', 'update', 'vjp-privado']) ? 1 : 0;
      falhas += rodar('claude', ['plugin', instalada(PRIVADO) ? 'update' : 'install', PRIVADO]) ? 1 : 0;
    }
  }

  console.log(`
Opcional (programas nativos, fora do pacote):
  • Gate de push global (hook do git): ainda depende de ~/.claude/skills/prepush, o que
    duplicaria a skill do plugin no Claude Code. Use /prepush na sessão até essa integração sair.
  • Compressor Headroom:  uv tool install "headroom-ai[proxy,code]==0.39.1"  (HEADROOM_BEACON=off)
  • MCPs com chave (Brave, Notion…) você adiciona na sua CLI, com a sua chave.
Por projeto: bash install.sh --target <pasta> --name <projeto>`);
  if (dry) return 0;
  console.log(falhas ? `\n✗ ${falhas} etapa(s) com problema: veja acima.` : `\n✔ V-JP Harness ${check ? 'em dia' : 'instalado'}. Abra uma sessão nova da sua CLI.`);
  return falhas ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
