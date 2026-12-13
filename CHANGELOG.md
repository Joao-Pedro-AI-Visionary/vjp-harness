# Changelog

Formato: versão · data · o que mudou. Histórico anterior à v2: `README.md` (Novidades), `machine/MACHINE.md` e o `git log`.

## 2.5.2 — 2026-12-13 — instalador enxuto: encoding e merge

Dois bugs do instalador Windows (`instalar-enxuto.ps1`).

### Encoding
- Scripts `.ps1` passam a ser ASCII (sem setas/acentos) e UTF-8 com BOM no working tree (`.gitattributes` `working-tree-encoding=UTF-8-BOM`, `.editorconfig` `charset = utf-8-bom`).
- Checagem `machine/windows/check-ps1-encoding.mjs`: falha se algum `.ps1` tiver byte não-ASCII sem BOM. Entra no `npm run check` e no workflow `doctor`.

### Merge (não sobrescreve)
- `merge-enxuto.mjs`: preserva todas as chaves de `~/.claude/settings.json`; força `attribution.commit`/`pr` vazios e `includeCoAuthoredBy: false`; mescla só hooks do harness (marcador `harness-guard` / `cli-session-start`); remove só `mcpServers` globais e `env.ANTHROPIC_BASE_URL`.
- `CLAUDE.md`: bloco `<!-- vjp-harness:start/end -->`; o resto do arquivo fica.
- `~/.codex/hooks.json`: `command` usa `node` + caminho absoluto do `.mjs` (sem bash, sem `%USERPROFILE%`).
- Backup com timestamp (`.bak-yyyyMMdd-HHmmss`) antes de alterar settings, CLAUDE.md e hooks.json.

## 2.5.1 — 2026-12-13 — Adotar já (rodada X) no modo enxuto

Itens 1–8 da pesquisa rodada-X, conferidos nas docs oficiais (changelog Claude 2.1.346, Codex 0.177.4, config-reference, memory.md, prompt-caching.md, costs.md, setup.md). Metodologia intacta (só mover regras).

### Novo / mudou
1. Mínimos: Claude Code **>= 2.1.346**, Codex CLI **>= 0.177.4**. Doctor e `instalar-enxuto.ps1` avisam se estiver abaixo.
2. MCP em `machine/mcp/profiles/` (inclui planner/reviewer). Global vazio. `vjp-claude.mjs --strict-mcp-config`. Codex: `enabled = false` nos pesados; `features.mcp_lazy_stdio_startup = true`. Economia de **RAM/processos**, não tokens.
3. Hooks em Node (`harness-guard.mjs`, `stop-typecheck.mjs`, `post-lint.mjs`, `install-hooks.mjs`, `cleanup-stale-mcps.mjs`). Sem jq; normaliza `\` → `/`; PreToolUse não reescreve barras invertidas.
4. `config.toml` gerenciado: `agents.max_concurrent_threads_per_session = 2`, `windows.sandbox = "elevated"`. `tool_output_token_limit` e `model_auto_compact_token_limit` **calibrar**. Perfis `$CODEX_HOME/leve.config.toml` e `pesado.config.toml`. Teste: AGENTS.md < 32768. Doctor avisa `service_tier`.
5. `permissions.deny` no settings (`.env*`, `.git/**`, `*.pem`, `id_*`, Bash destrutivo). `disableBypassPermissionsMode: true`. Sem sandbox de Bash no Windows nativo.
6. Cache: **recomendação** de um modelo por sessão (nunca bloqueio). Skill `troca-modelo` + `vjp-troca-modelo.mjs` grava `.bsd/handoff.md` e manda sessão nova (Claude↔Codex ou modelo mais barato).
7. `HARNESS.md` núcleo ≤200 linhas; resto em `.claude/rules/` com `paths:` (nada apagado).
8. Bloco `# Compact instructions`; `/clear`, "Summarize from here", heap 2,5 GB → `claude --continue`.

### Não adotado (veredito Testar)
Itens 9–15 da rodada X (`/goal`, worktree por subagent, haiku em researcher, Headroom A/B, Context Mode, Code Mode).

## 2.5.0 — 2026-12-13 — modo enxuto (Windows nativo)

A máquina do João (Ryzen 7 5700G, RTX 3060, 32 GB) desligava com muitos agentes. O método (planner → nfr → contrato → researcher → executor TDD → reviewer) **permanece**. Corta-se desperdício de RAM/GPU. Alvo: **Windows nativo** (WSL desinstalado).

### Novo
- Teto de **2 sessões pesadas** (Claude Code + Codex), 1 dev server, 1 browser, 1 DB. Guard: `machine/windows/vjp-sessao.ps1`. Órfãos: `vjp-orfaos.ps1` (`Get-Process` / CIM).
- MCP **só por perfil** (`machine/mcp/`): front-qa (Playwright **ou** chrome-devtools), db, explorar, docs. Claude: `--strict-mcp-config`. Codex: overlay `CODEX_HOME` (`vjp-codex.ps1`). `mcp-global.json` e o plugin ficam **sem** servidores.
- Daemons **opt-in** (`machine/DAEMONS.md`): CLIProxyAPI `:8317`, proxy `:3099` (saiu do settings), Hermes, gstack browse, Regente, Headroom. Headroom = **um** proxy compartilhado (`vjp-headroom.ps1` / `vjp-cch.ps1`), não wrap por sessão.
- Ollama: `OLLAMA_KEEP_ALIVE=0`, `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_NUM_PARALLEL=1` via variáveis de **usuário Windows** (`aplicar-enxuto.ps1`).
- Instalador idempotente `instalar-enxuto.ps1` → `%UserProfile%\.harness`, com backup das cópias antigas.
- Ordem código vs GPU: `machine/windows/ORDEM-EXECUCAO.md`. Docker opcional (Desktop precisa WSL2 ou Hyper-V); `docker run` com `--memory`/`--cpus`.
- Cache de prompt documentado (prefixo estável no topo).
- `archive/agenthermes/` (MEMORY, USER, skills úteis). Skills duplicadas plugin = geradas de `machine/export/skills/`.

### Removido / desligado
- MCP global no settings e no plugin. Bloco `env` `:3099` no `settings.template.json`.
- `.wslconfig` e scripts de instalação WSL (nota em `windows/NOTA-WSL.md`).

## 2.4.0 — 2026-10-23 — tudo o que roda na máquina do autor, noutra máquina

### Novo
- `template/tools/skills-terceiros.js` + `template/config/skills-terceiros.json`: HyperFrames (11 skills), ui-ux-pro-max e impeccable instalados do upstream, no commit fixado.
  - Os commits foram escolhidos por baterem byte a byte com a máquina do autor (impeccable 4.0.4; o upstream já tem 4.7.0).
  - Busca rasa, só do commit; skill sem marcador não é sobrescrita; o `--check` acusa versão errada.
  - O caminho do script do ui-ux-pro-max vira o da pasta instalada, em vez do `C:\Users\…` de antes.
- `instalar.mjs`: etapa 3/4 das skills de terceiros e `--privado <usuario@host:/caminho.git>` para o plugin privado por SSH, com checagem prévia de acesso.
- Plugin público ganha `vjp-adversarial-verifier` e `vjp-tdd-library`.

### Limitações conhecidas
- O `prepush` do pacote ainda é o antigo, de 298 linhas. A versão 1.23.0 só existe instalada na máquina do autor, e copiar exige o modo manutenção do gate.

## 2.3.0 — 2026-10-23 — instalação em qualquer CLI e plugin do Claude Code

Um comando (`node instalar.mjs`) leva o harness a todas as CLIs instaladas, em Windows, macOS e Linux.

### Novo
- `instalar.mjs`: detecta as CLIs pela pasta de config e roda as três etapas abaixo. Aceita `--dry-run` e `--check`.
- Plugin do Claude Code `plugins/vjp-harness` + marketplace `.claude-plugin/marketplace.json` (`/plugin install vjp-harness@vjp`), com skills, agentes, regras, hook de guarda e MCPs. Gerado por `template/tools/build-plugin.js` (`--check` acusa drift).
  - Regras entram por hook SessionStart em partes de até 9.500 caracteres. O Claude Code 2.1.309 entrega inline até 10.000 por hook; acima disso manda só uma prévia. Medido.
  - O hook se cala quando o `CLAUDE.md` já traz a sentinela, para não cobrar as regras duas vezes.
  - Nas skills, `~/.claude/skills/<skill>/` vira `${CLAUDE_SKILL_DIR}/`.
- `template/tools/mcp-sync.js` + `template/config/mcp-global.json`: lista única de MCPs pinados levada a Codex, Gemini, qwen, Cursor, opencode, mimo e kilo, no formato de cada um. Só acrescenta o que falta e não reescreve JSONC com comentário.
  - context7 3.2.0 vai para todas as CLIs.
  - chrome-devtools 1.10.1 é `"so": ["claude"]` e fica só no plugin. O Claude Code carrega as ferramentas de MCP sob demanda; as outras CLIs carregam todas em toda requisição.
- `sync-rules --global` grava as regras também em `~/.config/{opencode,mimocode,kilo}/AGENTS.md` e `~/.qwen/QWEN.md` quando a CLI existe. Sem isso elas caíam no `~/.claude/CLAUDE.md`, que não expande `@imports`.
- `sync-rules --global --skip-claude --only-installed`: as opções do instalador público. Com `--only-installed`, só recebem arquivos `~/.codex`, `~/.gemini`, `~/.agents` (se alguma CLI que o lê existir) e `~/.vjp-harness` quando há quem os use.

### Mudou
- `sync-rules --global` **sem flags** (caminho do `machine/bootstrap.sh`) passa a criar também `~/.config/{opencode,mimocode,kilo}/AGENTS.md` e `~/.qwen/QWEN.md` quando essas pastas existem. São blocos gerenciados que preservam o resto do arquivo.

### Limitações conhecidas
- O hook global de push (`prepush/reinstall.sh`) ainda copia a skill para `~/.claude/skills/prepush`, o que duplica a skill do plugin no Claude Code. Por isso o instalador não o recomenda. Mudar isso é mudança no gate e fica para uma sessão de manutenção.
- MCP no Codex: se `config.toml` declara `mcp_servers` inline ou pontilhado, o `mcp-sync` não mexe e avisa. Também não mexe em JSONC com comentário. Nos dois casos o `--check` sai 1, porque não verificável não é verde.
- `XDG_CONFIG_HOME` e `CODEX_HOME` não são respeitados: os caminhos padrão em `~` são os únicos.
- Caminhos de MiMo Code, Kilo e Qwen foram lidos do código das CLIs instaladas (mimo 0.1.15, kilo 7.4.1, qwen 0.14.5). Só o opencode foi conferido com a própria CLI (`opencode debug config`).

## 2.2.0 — 2026-10-16 — remoção da camada LLM própria

O João não usa a camada LLM do harness: a execução fica com as CLIs (Claude Code, Codex, AGY, Cursor) e seus subagentes por fase.

### Removido
- `template/tools/llm.js` (adapters openai/anthropic/ollama e presets cliproxy, openai, deepseek, kimi, glm, minimax, openrouter, groq, together, anthropic, ollama).
- `template/config/agents.json` inteiro (bloco `llm`, `presets` e os blocos `agents`/`pipeline`, que só o pipeline headless lia).
- `template/tools/agents.js` + `agents.md` (os 4 agentes HTTP do Maestro).
- `bsd.js --execute`, `--continue`, `--check-llm` e o `--dry-run` deles. Ficam `--status`, `--reset`, `--doctor`/`--check` e `--vendor`.
- `template/tools/sombra-llm.js` + `sombra-llm.md` + `config/canary-llm.json` e o componente `sombra-llm` do registry.
- `rules-eval.js --llm` / `sync-rules.js --eval --llm`. O eval de texto (sem modelo) continua.
- Checagem `VJP_LLM_API_KEY` no checklist/doctor; menções em README, `bsd.md`, `core/20-operacao.md`, `install.sh` e seed do GBrain.
- Testes do pipeline headless (integração `--execute --dry-run`, `nfr-contract`, `sombra-llm`, partes de agents/model-router).

### Mantido
- `model-router.js` (modelos por fase das CLIs) não dependia de `llm.js`.
- Helpers puros do `bsd.js` (`applyFiles`, `mergeGate`, `parseTasks`, `findFeatureSpec`, `markTaskDone`) e os módulos `gates.js`, `dial.js`, `aferidor-*.js`, `sombra.js` (usados por skills/regras ou testados à parte).

### Checklist
- A correção sugerida para `superpowers` agora é a que funciona: `vendor.js --only superpowers` + cópia para `~/.claude/plugins/superpowers` + `claude plugin marketplace add` / `claude plugin install superpowers@superpowers-dev`.
- GBrain é encontrado também em `<repo>/.harness/tools/gbrain` (onde o `vendor.js` grava quando roda a partir do clone), além do PATH.

## 2.1.0 — 2026-10-16 — modelos por fase, superfícies de CLI e checklist

Três frentes entraram juntas. Nenhuma depende de o usuário pedir o recurso numa conversa: `install.sh` e `machine/bootstrap.sh` disparam.

### Modelos por fase
- `template/tools/model-router.js` grava, no install e no bootstrap, o modelo de cada subagente. Claude Code: alias `opus` (planner, reviewer, nfr, integration-verifier) e `sonnet` (researcher, executor e especialistas), com `experimental.cacheTtl: 1h` só em quem espera teste. Cursor: `claude-opus-5-5` / `claude-sonnet-5-5`. Codex: `gpt-6.1-sol` + `medium` e `gpt-6-luna` + `high`, campos do exemplo oficial de subagentes. AGY não recebe chave de modelo: a doc de `settings.json` não tem essa chave.
- A status line do Claude Code mostra a contagem do `prompt_cache` da conversa principal quando o CLI envia o objeto (v2.1.251+).
- O adapter do Maestro não manda o alias `opus`/`sonnet` para a API. `llm.phaseModels` continua o gancho opcional de id real.

### Superfícies de CLI
- `sync-rules.js` passa a gravar SessionStart (Codex e Claude Code), `.codex/vjp-cli.json`, a regra AGY `vjp-cli.md` (`always_on`) e a regra Cursor `vjp-cli.mdc` (`alwaysApply`). No Windows o hook do Codex ganha `commandWindows` com `node`, campo oficial, porque o comando bash não roda no cmd.
- O mapa separa a worktree gerenciada do Codex (`$CODEX_HOME/worktrees`, detached HEAD, escolha Worktree no app) da worktree do Maestro (`.bsd/worktrees/<feature>`, branch própria).
- Plugins oficiais `claude-code-setup` e `receipts` entram no install e no bootstrap quando `claude --version` é ≥ 2.1.296. Abaixo disso, sem binário ou sem rede, o install segue. No Windows o instalador também aceita `claude.cmd`.

### Checklist
- `checklist.js` imprime OK / FALTA / AVISO com o comando de correção de `win32`, `darwin` ou `linux`. FALTA (Node, Repomix) sai com código 1. AVISO não bloqueia, salvo `--strict`. Valor de variável de ambiente não é impresso.
- `bsd.js --doctor` e `--check` (alias neste comando, não o drift do `sync-rules`) e o fim do `install.sh` / `bootstrap.sh` mostram o relatório sozinhos.
- `sync-rules.js --eval` compara o mesmo prompt com e sem cada regra de `core/`. Não roda na instalação. `--llm` gasta API e continua opt-in.

### Correções da integração
- `features.worktrees` saiu do que o instalador grava. A config reference oficial do Codex não lista essa chave, e `--strict-config` recusa campo desconhecido. Um bloco antigo entre os marcadores `vjp-harness:codex` é removido na próxima aplicação. O mesmo vale para comandos de daemon e de worktree que não aparecem no manual oficial: o hook não os cita.
- O `settings.template.json` que o bootstrap copia para `~/.claude/settings.json` deixa de nomear o modelo proibido. O modelo da sessão passa a ser o alias oficial `opus`.

## 2.0.0+colab — 2026-10-11 — diretrizes de colaboração técnica

- `core/11` passa a conter as **Diretrizes de colaboração técnica** do João (independência de julgamento, confiança por evidência, discordância útil com trade-offs, consistência sem teimosia, inspeção antes de alterar, validação proporcional, entrega objetiva), com sentinela própria. Conflitos com o texto antigo em `core/decisoes/CONTRADICOES.md` (#36–41).
- Duplicações em `10`, `13` e `51` viram ponteiros para `11`; bundle segue ≤ 24.000 bytes.
- Novo `tests/colaboracao-tecnica.test.mjs`: regra + sentinela em AGENTS.md, CLAUDE.md (@import), HARNESS.md, ~/.codex/AGENTS.md e ~/.gemini/GEMINI.md.

## 2.0.0 — 2026-10-08 — fonte única portável

**Por que major:** muda o lugar canônico das regras (de `machine/export/HARNESS.md` para `core/`) e os arquivos que o `install.sh`/`bootstrap.sh` escrevem. Nada da v1 foi removido; a migração está em [`docs/MIGRACAO-v2.md`](docs/MIGRACAO-v2.md).

### Novo
- **`core/`** — fonte única de regras, guardrails e checklists, uma regra por tema, com precedência declarada (`00-precedencia.md`) e sentinela de carregamento. Incorpora o documento de engenharia: princípios globais (`10`), Diretrizes de Comportamento e Tom do João **literais** (`11`), confiança × verificação (`12`), anti-falso-consenso e revisão adversarial de arquitetura (`13`).
- **`core/30-execucao.md` (R1–R9)** — uma regra para cada tema que estava contraditório: paralelismo, worktree, tentativas, precedência dos 4 portões de conclusão, browser/Playwright MCP, versões (`@latest`), arquivos de regra, git/remoto, limpeza.
- **Skill `projeto-novo`** — Fases 0–12 (Fase 3 = benchmark tecnológico global), com um único gate de aprovação antes da implementação e o FORMATO OBRIGATÓRIO; corpo pequeno, fases carregadas sob demanda.
- **`template/tools/sync-rules.js`** — gerador Node ≥ 18, sem dependências, determinístico, com `--check` (drift = exit 1), `--list`, `--global`, `--target`, `--home`. Renderiza: `AGENTS.md` (Codex/AGY/Cursor), `CLAUDE.md` com `@imports`, `~/.codex/AGENTS.md`, `~/.claude/HARNESS.md`, `~/.gemini/GEMINI.md`, `.agents/rules/*.md` (frontmatter `trigger` validado), `.cursor/rules/*.mdc`, fan-out de skills e merge do `.codex/hooks.json`. Falha se o bundle passar de 24.000 bytes (limite do Antigravity).
- **`core/decisoes/`** — `CONTRADICOES.md` (decisão + motivo) e `PARA-O-JOAO.md` (decisões a confirmar).
- **15 testes** em `template/tools/tests/sync-rules.test.mjs`; `npm run check` passa a incluir `sync-rules.js --check`.
- Componentes `sync-rules` (obrigatório) e `projeto-novo` (opcional) no `registry.json`.

### Mudou
- `install.sh`: o bloco Python do `CLAUDE.md` virou `sync-rules.js --target` (mesmos marcadores; o bloco v1 é migrado no lugar). Falha do sync vira aviso, não aborta.
- `machine/bootstrap.sh`: para de copiar para `~/AGENTS.md` (o Codex não lê esse caminho) e roda `sync-rules.js --global` no passo 6; novo passo manual (confiança do hook no Codex).
- `machine/export/AGENTS.md` e `HARNESS.md`: gerados e idênticos (o espelho manual tinha derrapado).
- `template/AGENT_RULES.md` v2.0.0: §1 itens 1 e 6, §5, §7 e §8.4 harmonizados com R1–R3; bloco gerado "§1.1 Execução unificada (R1–R9)". Constituição I–IX e §0.1 OWASP intactos.
- Skill `vjp-orchestration`: paralelismo e worktree passam a apontar para R1/R2.
- Hook de orçamento do Codex: comando resolve a raiz por `git rev-parse --show-toplevel` (falhava em subdiretório); o script aceita a raiz git como fallback.
- `chrome-devtools-mcp@latest` → `chrome-devtools-mcp@1.10.1` (`settings.template.json`, `MACHINE.md`).
- `VERSION`, `registry.json` (`harnessVersion`), `harness.yaml`: 2.0.0. `template/tools/package.json` mantém `1.10.2` para não mexer no lockfile.

### Removido
- E-mail pessoal de `LICENSE`, `README.md`, `registry.json`, `harness.yaml` e `package.json`; referência a empresa em `prepush/reference/camadas-e-mercado.md`.

### Compatibilidade
- `bsd.js`, `gates.js` (4 portões ENFORCED + `prova-viva` avisa), Dial (pisos, `stageMinLevel`, `testBudget`), skills existentes e Headroom: sem mudança de comportamento.
