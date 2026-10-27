#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# prepush — gate mecânico (v1.23.1). Roda em Git Bash (Windows) e WSL.
#
# Uso:  gate.sh [--base <branch>] [--no-rebase] [--hook] [--skip=a,b,c] [--json <arquivo>]
#
#   --base       branch de integração (padrão: git config prepush.base, senão
#                upstream, senão a primeira que existir em homol/develop/main/master)
#   --no-rebase  bloqueia em vez de rebasear quando a branch está atrás
#   --hook       modo hook de git (sem rebase, sem cor)
#   --skip=      pula camadas. Opcionais: estatico, colisao, cobertura.
#                Obrigatórias (sync, segredos, sobe, testes, integracao, contrato) só com
#                PREPUSH_EMERGENCIA="<motivo>" no ambiente — registrado em
#                ~/.prepush-emergencias.log e no resumo.
#   --json       grava o resultado por camada em JSON
#
# Perfis (spec vjp-harness/specs/prepush-rigido §4.1):
#   nest     prisma generate → build → DI do Nest · jest (menos integração) ·
#            *.integration.test.ts contra Postgres descartável (Docker)
#   vite     build · vitest run (com vitest) ou o script test do repo (sem vitest)
#   generico prepush.testcmd → npm test / pytest / go test
# Em nest/vite a régua é do gate: prepush.testcmd e hooks.testcmd são ignorados.
#
# Camada contrato (v1.23.0, spec vjp-harness/specs/backend-contract-guardian §5): liga
# sozinha no repositório que tem contratos/guardiao.json na árvore de HEAD — nenhuma
# lista global. Roda o backend-contract-guardian (matriz, evidência, defeitos,
# bloqueios, specs, mudança sem teste) e o schema contra a base.
#
# Limites: PREPUSH_LIMITE_TESTES_MIN (padrão 240) e PREPUSH_LIMITE_PASSO_MIN (30).
# Estourar é bloqueio. No hook (--hook), o primeiro bloqueio encerra as camadas caras.
#
# Saída: relatório em stderr, PREPUSH_RESULT=ok|bloqueado em stdout.
# Código: 0 ok · 1 bloqueado · 2 uso/ambiente.
# ---------------------------------------------------------------------------
set -uo pipefail
GATE_VERSAO="1.23.3"
GATE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CAMADAS="sync segredos estatico contrato sobe testes integracao colisao cobertura"
OBRIGATORIAS="sync segredos sobe testes integracao contrato"
INTEG_SHARDS=4
LIMITE_TESTES_MIN=${PREPUSH_LIMITE_TESTES_MIN:-240}; LIMITE_PASSO_MIN=${PREPUSH_LIMITE_PASSO_MIN:-30}
case "$LIMITE_TESTES_MIN" in ''|*[!0-9]*|0) LIMITE_TESTES_MIN=240 ;; esac
case "$LIMITE_PASSO_MIN" in ''|*[!0-9]*|0) LIMITE_PASSO_MIN=30 ;; esac

BASE=""; NO_REBASE=0; HOOK=0; SKIP=""; JSON=""
while [ $# -gt 0 ]; do
  case "$1" in
    --base=*) BASE="${1#*=}" ;;
    --base) shift; BASE="${1:-}" ;;
    --no-rebase) NO_REBASE=1 ;;
    --hook) HOOK=1; NO_REBASE=1 ;;
    --skip=*) SKIP="${1#*=}" ;;
    --skip) shift; SKIP="${1:-}" ;;
    --json=*) JSON="${1#*=}" ;;
    --json) shift; JSON="${1:-}" ;;
  esac
  shift
done

if [ "$HOOK" -eq 1 ] || [ ! -t 2 ]; then RED=""; GRN=""; YLW=""; DIM=""; BLD=""; RST="";
else RED=$'\033[31m'; GRN=$'\033[32m'; YLW=$'\033[33m'; DIM=$'\033[2m'; BLD=$'\033[1m'; RST=$'\033[0m'; fi
say()  { printf '%s\n' "$*" >&2; }
ok()   { say "${GRN}✔ $*${RST}"; }
warn() { say "${YLW}⚠ $*${RST}"; }
fail() { say "${RED}✖ $*${RST}"; }
skip() { case ",$SKIP," in *",$1,"*) return 0;; esac; return 1; }

# Estado por camada sem array associativo (bash 3.2 do macOS não tem `declare -A`).
for k in $CAMADAS; do eval "ST_$k=''; NOTA_$k=''"; done
BLOQUEADO=0
marca() { eval "ST_$1=\$2; NOTA_$1=\${3:-}"; [ "$2" = "bloqueado" ] && BLOQUEADO=1; return 0; }
st()   { eval "printf '%s' \"\${ST_$1:-}\""; }
nota() { eval "printf '%s' \"\${NOTA_$1:-}\""; }

# Caminho que programa nativo do Windows (node, git) entende.
nativo() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }

# Binários instalados pelo winget ficam fora do PATH do Git Bash até reabrir o shell.
if [ -n "${LOCALAPPDATA:-}" ] && command -v cygpath >/dev/null 2>&1; then
  WG="$(cygpath -u "$LOCALAPPDATA")/Microsoft/WinGet"
  export PATH="$PATH:$WG/Links"
  for d in "$WG"/Packages/Gitleaks.Gitleaks_*; do [ -d "$d" ] && export PATH="$PATH:$d"; done
fi
ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || { fail "não é um repositório git"; exit 2; }
cd "$ROOT" || exit 2
LOGDIR="${TMPDIR:-/tmp}/prepush-$(basename "$ROOT")"; RECIBOS="$LOGDIR/recibos"; mkdir -p "$RECIBOS"

# ── Camada 0 · contexto ─────────────────────────────────────────────────────
BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null)
[ "$BRANCH" = "HEAD" ] && { fail "HEAD solto (detached); faça checkout de uma branch"; exit 2; }
REMOTE=$(git config --get "branch.$BRANCH.remote" || echo origin)
git remote get-url "$REMOTE" >/dev/null 2>&1 || { fail "remoto '$REMOTE' não existe"; exit 2; }

# Camada obrigatória só sai com emergência declarada por humano, e fica registrada.
PULA_OBRIG=""
for c in $(printf '%s' "$SKIP" | tr ',' ' '); do
  case " $OBRIGATORIAS " in *" $c "*) PULA_OBRIG="$PULA_OBRIG $c" ;; esac
done
if [ -n "$PULA_OBRIG" ]; then
  if [ -z "${PREPUSH_EMERGENCIA:-}" ]; then
    fail "--skip de camada obrigatória ($PULA_OBRIG ) sem PREPUSH_EMERGENCIA=\"<motivo>\". Gate vermelho se corrige, não se pula."
    exit 2
  fi
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$(basename "$ROOT")" "$BRANCH" "$(git rev-parse --short HEAD)" "${PULA_OBRIG# }" "$PREPUSH_EMERGENCIA" >> "$HOME/.prepush-emergencias.log"
  warn "EMERGÊNCIA: pulando$PULA_OBRIG — motivo: $PREPUSH_EMERGENCIA (registrado em ~/.prepush-emergencias.log)"
fi

# Perfil e gerenciador de pacotes
PERFIL=generico; PM=npm
if [ -f package.json ]; then
  [ -f pnpm-lock.yaml ] && PM=pnpm
  [ -f yarn.lock ] && PM=yarn
  dep() { node -e 'const p=require("./package.json");const d={...p.dependencies,...p.devDependencies};process.exit(d[process.argv[1]]?0:1)' "$1" 2>/dev/null; }
  if dep @nestjs/core; then PERFIL=nest; elif dep vite; then PERFIL=vite; fi
fi
tem_script() { [ -f package.json ] && node -e 'process.exit(require("./package.json").scripts?.[process.argv[1]]?0:1)' "$1" 2>/dev/null; }
# v1.23.1: no perfil vite o runner é o que o repo declara. Com vitest, `vitest run`; sem vitest,
# o script test do próprio repo (ex.: node --test). Vite sem vitest caía no npx e bloqueava a
# suíte verde com "Cannot find package 'vite'" (gate de 25/10/2026, PRUMO).
VITE_RUNNER=""
if [ "$PERFIL" = vite ]; then
  if dep vitest; then VITE_RUNNER=vitest; elif tem_script test; then VITE_RUNNER=script; else VITE_RUNNER=nenhum; fi
fi
run_script() { case "$PM" in pnpm) pnpm run -s "$@" ;; yarn) yarn -s "$@" ;; *) npm run -s "$@" ;; esac; }
X() { case "$PM" in pnpm) pnpm exec "$@" ;; yarn) yarn -s "$@" ;; *) npx --no-install "$@" ;; esac; }

if ! skip sync; then
  say "${DIM}▶ fetch $REMOTE --prune${RST}"
  git fetch "$REMOTE" --prune --quiet 2>"$LOGDIR/fetch.log" || { fail "fetch falhou: $(tail -1 "$LOGDIR/fetch.log")"; exit 2; }
fi

if [ -z "$BASE" ]; then BASE=$(git config --get prepush.base || true); fi
if [ -z "$BASE" ]; then
  for c in homol develop main master; do
    git show-ref --verify --quiet "refs/remotes/$REMOTE/$c" && { BASE="$c"; break; }
  done
fi
UPSTREAM=""
# `rev-parse --abbrev-ref @{u}` ecoa "@{u}" literal quando não há upstream — validar antes.
if git rev-parse --verify -q '@{u}' >/dev/null 2>&1; then UPSTREAM=$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null); fi
# Sem base remota (repo novo, primeira publicação): não há do que estar atrás.
SEM_BASE=0; EMPTY_TREE=$(git hash-object -t tree /dev/null)
if [ -z "$BASE" ] || ! git show-ref --verify --quiet "refs/remotes/$REMOTE/$BASE"; then
  if [ -n "$UPSTREAM" ]; then BASE="${UPSTREAM#"$REMOTE"/}"; else SEM_BASE=1; BASE="${BASE:-$BRANCH}"; fi
fi
# Remoto sem refspec de fetch: busca a base e a própria branch por refspec explícito.
if ! skip sync && [ "$SEM_BASE" -eq 0 ]; then
  if [ -z "$(git config --get-all "remote.$REMOTE.fetch" 2>/dev/null)" ]; then
    warn "remoto '$REMOTE' sem remote.$REMOTE.fetch — corrija: git config remote.$REMOTE.fetch '+refs/heads/*:refs/remotes/$REMOTE/*'"
  fi
  git fetch --quiet "$REMOTE" "+refs/heads/$BASE:refs/remotes/$REMOTE/$BASE" 2>>"$LOGDIR/fetch.log" || true
  git fetch --quiet "$REMOTE" "+refs/heads/$BRANCH:refs/remotes/$REMOTE/$BRANCH" 2>>"$LOGDIR/fetch.log" || true
fi
if [ "$BRANCH" = "$BASE" ] && [ -n "$UPSTREAM" ]; then BASE="${UPSTREAM#"$REMOTE"/}"; fi
if [ "$SEM_BASE" -eq 1 ]; then RANGE="HEAD"; elif [ -n "$UPSTREAM" ]; then RANGE="$UPSTREAM..HEAD"; else RANGE="$REMOTE/$BASE..HEAD"; fi
N_OUT=$(git rev-list --count "$RANGE" 2>/dev/null || echo 0)

say ""
say "${BLD}prepush $GATE_VERSAO · $(basename "$ROOT") · perfil $PERFIL${RST}"
say "${DIM}  branch : $BRANCH${UPSTREAM:+ (upstream $UPSTREAM)}"
say "  base   : $([ "$SEM_BASE" -eq 1 ] && echo "(nenhuma no remoto — primeira publicação)" || echo "$REMOTE/$BASE")"
say "  a subir: $N_OUT commit(s) em $RANGE${RST}"
git log --oneline "$RANGE" 2>/dev/null | head -15 | sed 's/^/    /' >&2
say ""

# ── Camada 1 · sincronizar ──────────────────────────────────────────────────
# v1.22: no hook, branch atrás da base BLOQUEIA. O que se testa tem de ser o que
# o merge vai produzir (incidente 12/09/2026: #129 entrou com a homol 8 commits à frente).
if skip sync; then marca sync pulado "emergencia"; elif [ "$SEM_BASE" -eq 1 ]; then
  ok "primeira publicação: nada no remoto para sincronizar"; marca sync ok "sem base remota"
else
  SUJA=0; [ -n "$(git status --porcelain --untracked-files=no)" ] && SUJA=1
  [ "$SUJA" -eq 1 ] && { warn "árvore suja (não sobe no push, mas impede rebase):"; git status --short --untracked-files=no | head -6 | sed 's/^/    /' >&2; }
  ATRAS=0
  git merge-base --is-ancestor "$REMOTE/$BASE" HEAD || ATRAS=1
  if [ -n "$UPSTREAM" ] && [ "$UPSTREAM" != "$REMOTE/$BASE" ] && [ "$(git rev-list --count "HEAD..$UPSTREAM")" -gt 0 ]; then ATRAS=1; fi
  ALVOS="$REMOTE/$BASE$([ -n "$UPSTREAM" ] && [ "$UPSTREAM" != "$REMOTE/$BASE" ] && echo " e $UPSTREAM")"
  if [ "$ATRAS" -eq 0 ]; then
    ok "sincronizada: contém $ALVOS"; marca sync ok
  elif [ "$SUJA" -eq 1 ]; then
    fail "branch ATRÁS de $ALVOS e árvore suja: commit ou stash, depois rode /prepush"
    marca sync bloqueado "atras da base + arvore suja"
  elif [ "$NO_REBASE" -eq 1 ]; then
    fail "branch ATRÁS de $ALVOS ($(git rev-list --count "HEAD..$REMOTE/$BASE") commit(s) na base). Rode /prepush: ele rebaseia e revalida a árvore que o merge vai produzir."
    marca sync bloqueado "atras da base"
  else
    say "${DIM}▶ rebase em $REMOTE/$BASE${RST}"
    ALVO="$REMOTE/$BASE"
    if [ -n "$UPSTREAM" ] && [ "$(git rev-list --count "HEAD..$UPSTREAM")" -gt 0 ]; then ALVO="$UPSTREAM"; fi
    if git rebase --quiet "$ALVO" >"$LOGDIR/rebase.log" 2>&1; then
      if [ "$ALVO" != "$REMOTE/$BASE" ] && ! git merge-base --is-ancestor "$REMOTE/$BASE" HEAD; then
        git rebase --quiet "$REMOTE/$BASE" >>"$LOGDIR/rebase.log" 2>&1 || { git rebase --abort; fail "conflito ao rebasear em $REMOTE/$BASE (abortado)"; marca sync bloqueado "conflito"; }
      fi
      [ "$(st sync)" != "bloqueado" ] && { ok "rebase feito em $ALVO"; marca sync ok "rebase em $ALVO"; }
    else
      git rebase --abort 2>/dev/null
      fail "conflito no rebase em $ALVO (abortado). Resolva à mão: git rebase $ALVO"
      grep -E "^CONFLICT" "$LOGDIR/rebase.log" | head -5 | sed 's/^/    /' >&2
      marca sync bloqueado "conflito"
    fi
  fi
fi
N_OUT=$(git rev-list --count "$RANGE" 2>/dev/null || echo 0)
if [ "$SEM_BASE" -eq 1 ]; then DIFF_RANGE="$EMPTY_TREE..HEAD"; LOG_OPTS="HEAD"; else DIFF_RANGE="$REMOTE/$BASE...HEAD"; LOG_OPTS="$DIFF_RANGE"; fi
TREE=$(git rev-parse 'HEAD^{tree}')
BASE_SHA=$([ "$SEM_BASE" -eq 0 ] && git rev-parse "$REMOTE/$BASE" 2>/dev/null || echo "-")

# Recibo por ÁRVORE (spec §4.3): rebase invalida; só a mensagem do commit não.
# Validade de 12 h. Aviso de pré-existente depende também da base.
recibo_ok() { local f="$RECIBOS/$1"; [ -f "$f" ] && [ "$(cat "$f" 2>/dev/null)" = "$GATE_VERSAO:$TREE${2:+:$2}" ] && [ -n "$(find "$f" -mmin -720 2>/dev/null)" ]; }
grava_recibo() { printf '%s' "$GATE_VERSAO:$TREE${2:+:$2}" > "$RECIBOS/$1"; }

# ── Limpeza (worktree da base e Postgres descartável) ───────────────────────
WT_BASE=""; PG_NOME=""; PG_NOME_BASE=""; PG_TESTES=0; PG_AMB=0; PG_DB_BASE=""; PG_DB_ADMIN=""; DOCKER=()
dk() { MSYS_NO_PATHCONV=1 "${DOCKER[@]}" "$@"; }
pg_vivo() { [ -n "${1:-}" ] && dk exec "$1" pg_isready -U prepush -d prepush >/dev/null 2>&1; }
url_responde() { # $1 = URL postgres · 0 se host:porta aceita conexão TCP
  local h p
  h=$(printf '%s' "$1" | sed -E 's#^[a-zA-Z+]+://([^@/]*@)?([^:/?]+).*#\2#')
  p=$(printf '%s' "$1" | sed -nE 's#^[a-zA-Z+]+://([^@/]*@)?[^:/?]+:([0-9]+).*#\2#p'); p=${p:-5432}
  (exec 3<>/dev/tcp/"$h"/"$p") 2>/dev/null
}
# v1.23.3: com TESTES_PG_URL do ambiente, a base ganha um DATABASE PRÓPRIO no mesmo servidor
# (mesmo motor de HEAD), migrado com as migrações da base. Rodar no cwd da worktree da base.
# SQL no servidor de $1. Prisma 7 tirou o --url do `db execute` (a URL vem do prisma.config, que lê
# DATABASE_URL); Prisma ≤6 exige --url. Tenta os dois (medido com o prisma 7.7.0 do CoverPay-Backend).
pg_sql() { # $1 = URL · $2 = arquivo .sql · $3 = log
  { DATABASE_URL="$1" com_limite "${LIMITE_PASSO_MIN:-10}" X prisma db execute --file "$(nativo "$2")" \
    || DATABASE_URL="$1" com_limite "${LIMITE_PASSO_MIN:-10}" X prisma db execute --url "$1" --file "$(nativo "$2")"; } >"$3" 2>&1
}
pg_db_proprio() { # $1 = URL do ambiente · 0 criado e migrado (PG_URL) · 1 não deu para criar · 2 migrate falhou
  local url="$1" nome nova
  nome="prepush_base_$$_$(date +%s)"
  nova=$(printf '%s' "$url" | sed -E "s#^([a-zA-Z+]+://[^/?]+)(/[^?]*)?#\1/$nome#")
  [ "$nova" != "$url" ] && printf '%s' "$nova" | grep -F "/$nome" >/dev/null || return 1
  printf 'CREATE DATABASE "%s";\n' "$nome" > "$LOGDIR/testes-base-createdb.sql"
  pg_sql "$url" "$LOGDIR/testes-base-createdb.sql" "$LOGDIR/testes-base-createdb.log" || return 1
  PG_DB_BASE="$nome"; PG_DB_ADMIN="$url"; PG_URL="$nova"
  DATABASE_URL="$PG_URL" com_limite "$LIMITE_PASSO_MIN" X prisma migrate deploy >"$LOGDIR/testes-base-migrate.log" 2>&1 || return 2
  return 0
}
pg_db_solta() { # apaga o database da base criado por pg_db_proprio (só ele: o nome é deste processo)
  [ -n "$PG_DB_BASE" ] || return 0
  printf 'DROP DATABASE IF EXISTS "%s";\n' "$PG_DB_BASE" > "$LOGDIR/testes-base-dropdb.sql"
  (cd "$ROOT" && pg_sql "$PG_DB_ADMIN" "$LOGDIR/testes-base-dropdb.sql" "$LOGDIR/testes-base-dropdb.log") \
    || warn "database $PG_DB_BASE da base ficou no servidor de TESTES_PG_URL (DROP falhou; log: $LOGDIR/testes-base-dropdb.log)"
  PG_DB_BASE=""; PG_DB_ADMIN=""
}
desliga_junção() {
  [ -L "$1/node_modules" ] || [ -e "$1/node_modules" ] || return 0
  node -e 'try{require("fs").unlinkSync(process.argv[1])}catch(e){}' "$(nativo "$1/node_modules")" 2>/dev/null
  [ -L "$1/node_modules" ] || [ -e "$1/node_modules" ] && return 1
  return 0
}
limpar() {
  if [ -n "$WT_BASE" ] && [ -d "$WT_BASE" ]; then
    if desliga_junção "$WT_BASE"; then git worktree remove --force "$(nativo "$WT_BASE")" >/dev/null 2>&1 || rm -rf "$WT_BASE"
    else warn "worktree da base mantido em $WT_BASE: a junção de node_modules não saiu (não apago para não levar o node_modules do repo junto)"; fi
  fi
  [ -n "$PG_NOME" ] && dk rm -f "$PG_NOME" >/dev/null 2>&1
  [ -n "$PG_NOME_BASE" ] && dk rm -f "$PG_NOME_BASE" >/dev/null 2>&1
  pg_db_solta
  return 0
}
trap limpar EXIT

# ── Limite de tempo por passo e parada cedo no hook ─────────────────────────
# Estourar o limite é BLOQUEIO, nunca verde: ferramenta que trava não vira sucesso.
# PREPUSH_LIMITE_TESTES_MIN (jest/vitest/testcmd) e PREPUSH_LIMITE_PASSO_MIN (build,
# DI, prisma, guardião). Valor inválido volta ao padrão; limite baixo só faz bloquear.
# O cão de guarda é node (com-limite.js): no Windows um watchdog em bash deixava jest
# órfão, porque a cadeia de processos do Git Bash se quebra (medido em 14/09/2026).
com_limite() { # $1 = minutos; resto = comando. X, run_script e bash viram executáveis reais.
  local min="$1"; shift
  case "$1" in
    X) shift; case "$PM" in pnpm) set -- pnpm exec "$@" ;; yarn) set -- yarn -s "$@" ;; *) set -- npx --no-install "$@" ;; esac ;;
    run_script) shift; case "$PM" in pnpm) set -- pnpm run -s "$@" ;; yarn) set -- yarn -s "$@" ;; *) set -- npm run -s "$@" ;; esac ;;
    bash) shift; set -- "$(nativo "$BASH")" "$@" ;;
  esac
  node "$(nativo "$GATE_DIR/com-limite.js")" "$min" "$@"
}
# No hook, depois de um bloqueio as camadas caras não rodam: o push já está barrado.
# No /prepush (sem --hook) tudo roda, para mostrar todos os problemas de uma vez.
parar_cedo() { [ "$HOOK" -eq 1 ] && [ "$BLOQUEADO" -eq 1 ]; }

# ── Suítes: execução, falhas e prova de pré-existência (spec §4.5) ──────────
sem_cor() { sed 's/\x1b\[[0-9;]*m//g' "$1"; }
# O jest imprime a suíte relativa ao cwd no progresso e ao rootDir no resumo
# ("src/modules/x.test.ts" e "modules/x.test.ts"): normaliza para o caminho do repo.
suites_falhas() {
  local p
  local raiz; raiz="$(nativo "$ROOT")"
  # jest/vitest: "FAIL <arquivo>" · node --test: "test at <arquivo>:L:C" (spec) ou
  # "location: '<arquivo>:L:C'" (tap), relativo ao cwd ou absoluto.
  { sem_cor "$1" | grep -oE '^[[:space:]]*FAIL[[:space:]]+[^[:space:]]+' | awk '{print $2}'
    sem_cor "$1" | sed -nE "s/^[[:space:]]*test at (.+):[0-9]+:[0-9]+[[:space:]]*\$/\1/p; s/^[[:space:]]*location: '(.+):[0-9]+:[0-9]+'[[:space:]]*\$/\1/p"
  } | sed 's#\\\\#/#g; s#\\#/#g' | sed "s#^${raiz//#/\\#}/##I" | sort -u \
    | while IFS= read -r p; do
        if [ -f "$ROOT/$p" ]; then printf '%s\n' "$p"
        else git -C "$ROOT" ls-files | grep -E "(^|/)${p//./\\.}$" | head -1 | grep . || printf '%s\n' "$p"; fi
      done | sort -u
}
PG_URL=""
# v1.23.2: o --testPathIgnorePatterns da linha de comando SUBSTITUI a lista do jest.config, então
# o filtro de *.pg.test.ts do repo (sem TESTES_PG_URL) não vale aqui. As .pg rodam contra um
# Postgres descartável (camada testes); sem banco, saem da execução e a camada bloqueia como
# ambiente, com as .pg listadas como não verificáveis (spec §4.5, gates de 27/10/2026).
IGNORA_UNIT='\.integration\.test\.ts$'
rodar_unit() { # $1 = diretório; resto = suítes (vazio = todas)
  local dir="$1"; shift
  case "$PERFIL" in
    nest) (cd "$dir" && FORCE_COLOR=0 NODE_OPTIONS="--max-old-space-size=4096" com_limite "$LIMITE_TESTES_MIN" X jest --testPathIgnorePatterns "$IGNORA_UNIT" --maxWorkers=50% --workerIdleMemoryLimit=1024MB ${1:+--runTestsByPath} "$@") ;;
    vite)
      case "$VITE_RUNNER" in
        vitest) (cd "$dir" && NO_COLOR=1 com_limite "$LIMITE_TESTES_MIN" X vitest run "$@") ;;
        script) # a suíte inteira do próprio repo; com suítes, elas vão como argumento do script
          case "$PM" in
            npm) (cd "$dir" && NO_COLOR=1 com_limite "$LIMITE_TESTES_MIN" npm test -s ${1:+--} "$@") ;;
            *) (cd "$dir" && NO_COLOR=1 com_limite "$LIMITE_TESTES_MIN" "$PM" test "$@") ;;
          esac ;;
        *) echo "perfil vite sem vitest e sem script test" >&2; return 2 ;;
      esac ;;
  esac
}
desc_unit() {
  case "$PERFIL:$VITE_RUNNER" in
    nest:*) echo 'jest (tudo menos *.integration.test.ts)' ;;
    vite:vitest) echo 'vitest run' ;;
    vite:script) echo "$PM test (sem vitest: script test do repo)" ;;
    *) echo 'nenhum runner' ;;
  esac
}
rodar_integ() { # $1 = diretório; resto = suítes (vazio = todas, com --shard)
  local dir="$1"; shift
  (cd "$dir" && FORCE_COLOR=0 NODE_OPTIONS="--max-old-space-size=6144" DATABASE_URL="$PG_URL" TEST_DATABASE_URL="$PG_URL" com_limite "$LIMITE_TESTES_MIN" X jest --runInBand "$@")
}
# v1.23.2: a base roda as suítes vermelhas de HEAD em LOTES. Numa linha só, 134 caminhos passavam
# dos 8191 caracteres do cmd (o npx é shim .cmd no Windows): "Linha de comando muito longa", base
# não avaliada (gate de 27/10/2026, CoverPay-Front). O critério não muda: cada suíte é rodada na
# base e conferida. Mais rígido que antes: lote sem resultado ou que estoura o limite = base não avaliada.
LOTE_MAX_CHARS=6000
base_em_lotes() { # $1 = camada; resto = suítes · 0 rodou todos os lotes · 1 algum lote não rodou
  local camada="$1"; shift
  local log="$LOGDIR/$camada-base.log" parcial="$LOGDIR/$camada-base-lote.log" lote=() tam=0 rc n=0
  : > "$log"
  while [ $# -gt 0 ] || [ "${#lote[@]}" -gt 0 ]; do
    if [ $# -gt 0 ] && { [ "${#lote[@]}" -eq 0 ] || [ $((tam + ${#1} + 3)) -le "$LOTE_MAX_CHARS" ]; }; then
      lote+=("$1"); tam=$((tam + ${#1} + 3)); shift; continue
    fi
    n=$((n + 1))
    case "$camada" in
      testes) rodar_unit "$WT_BASE" "${lote[@]}" > "$parcial" 2>&1; rc=$? ;;
      integracao) rodar_integ "$WT_BASE" --runTestsByPath "${lote[@]}" > "$parcial" 2>&1; rc=$? ;;
    esac
    { printf '### lote %s (%s suíte(s))\n' "$n" "${#lote[@]}"; cat "$parcial"; } >> "$log"
    [ "$rc" -eq 124 ] && return 1
    # cada lote tem de mostrar resultado (contagem, não grep -q: ver a checagem em prova_base)
    [ "$(sem_cor "$parcial" | grep -cE '^[[:space:]]*(PASS|FAIL|✓|×|✔|✖|ok [0-9]+|not ok [0-9]+)[[:space:]]')" -gt 0 ] || return 1
    lote=(); tam=0
  done
  rm -f "$parcial"
  return 0
}
prova_base() { # $1 = camada, $2 = lista de suítes vermelhas em HEAD · 0 todas pré-existentes · 1 há nova · 2 base não avaliada
  local camada="$1" lista="$2" novas="$LOGDIR/$1-novas.txt" pre="$LOGDIR/$1-preexistentes.txt" s
  : > "$novas"; : > "$pre"
  [ -s "$lista" ] && [ "$SEM_BASE" -eq 0 ] || return 2
  if [ -z "$WT_BASE" ]; then
    local wt="$LOGDIR/base-wt"
    if [ -d "$wt" ]; then desliga_junção "$wt" || return 2; git worktree remove --force "$(nativo "$wt")" >/dev/null 2>&1 || rm -rf "$wt"; fi
    git worktree prune 2>/dev/null
    git worktree add --detach "$(nativo "$wt")" "$REMOTE/$BASE" >"$LOGDIR/base-wt.log" 2>&1 || return 2
    WT_BASE="$wt"
    node -e 'require("fs").symlinkSync(process.argv[1],process.argv[2],"junction")' "$(nativo "$ROOT/node_modules")" "$(nativo "$WT_BASE/node_modules")" >>"$LOGDIR/base-wt.log" 2>&1 || return 2
  fi
  local existentes=()
  while IFS= read -r s; do
    [ -z "$s" ] && continue
    if [ -f "$WT_BASE/$s" ]; then existentes+=("$s"); else printf '%s\n' "$s" >> "$novas"; fi
  done < "$lista"
  if [ "${#existentes[@]}" -gt 0 ]; then
    # .pg na base: banco PRÓPRIO, limpo e migrado com as migrações da BASE. O banco de HEAD tem o
    # schema de HEAD e os dados da rodada de HEAD; nele uma regressão viraria "pré-existente".
    # v1.23.3: vale também com TESTES_PG_URL do ambiente (PG_AMB): database próprio no mesmo
    # servidor ou, sem permissão para criar, Postgres descartável. Sem nenhum dos dois, a base fica
    # NÃO VERIFICÁVEL e bloqueia; nunca roda no banco de HEAD.
    local pg_base=0 head_nome="$PG_NOME" head_url="$PG_URL" head_porta="${PG_PORTA:-}" head_tpu="${TESTES_PG_URL:-}"
    rm -f "$LOGDIR/$camada-base-pg-motivo.txt"
    if [ "$camada" = testes ] && { [ "${PG_TESTES:-0}" -eq 1 ] || [ "${PG_AMB:-0}" -eq 1 ]; } && printf '%s\n' "${existentes[@]}" | grep -E '\.pg\.test\.ts$' >/dev/null; then
      cd "$WT_BASE" || return 2
      local rc_pg=1 base_url=""
      if [ "${PG_AMB:-0}" -eq 1 ]; then
        pg_db_proprio "$head_tpu"; rc_pg=$?; base_url="$PG_URL"
      fi
      if [ "$rc_pg" -eq 1 ]; then
        PG_NOME=""; pg_descartavel testes-base; rc_pg=$?; base_url="$PG_URL"
        PG_NOME_BASE="$PG_NOME"
      fi
      cd "$ROOT" || return 2
      PG_NOME="$head_nome"; PG_PORTA="$head_porta"; PG_URL="$head_url"
      if [ "$rc_pg" -ne 0 ] || [ -z "$base_url" ] || [ "$base_url" = "$head_tpu" ]; then
        [ -n "$PG_NOME_BASE" ] && dk rm -f "$PG_NOME_BASE" >/dev/null 2>&1; PG_NOME_BASE=""
        pg_db_solta
        printf 'suítes .pg da base NÃO VERIFICÁVEIS: sem banco próprio para a base (%s; logs: %s) — ambiente. A base nunca roda no banco de HEAD.\n' \
          "$([ "$rc_pg" -eq 2 ] && echo 'migrate da base falhou' || echo 'sem CREATE DATABASE no servidor de TESTES_PG_URL e sem Docker')" \
          "$LOGDIR/testes-base-createdb.log, $LOGDIR/testes-base-docker.log, $LOGDIR/testes-base-migrate.log" > "$LOGDIR/$camada-base-pg-motivo.txt"
        return 2
      fi
      export TESTES_PG_URL="$base_url"; pg_base=1
    fi
    base_em_lotes "$camada" "${existentes[@]}"; local rc_lotes=$?
    if [ "$pg_base" -eq 1 ]; then
      if [ -n "$PG_NOME_BASE" ]; then pg_vivo "$PG_NOME_BASE" || rc_lotes=1; else url_responde "$TESTES_PG_URL" || rc_lotes=1; fi
      [ -n "$PG_NOME_BASE" ] && dk rm -f "$PG_NOME_BASE" >/dev/null 2>&1; PG_NOME_BASE=""
      pg_db_solta
      export TESTES_PG_URL="$head_tpu"
    fi
    [ "$rc_lotes" -eq 0 ] || return 2
    # Contagem, não `grep -q`: com pipefail, o grep -q sai na 1ª linha, o sed toma SIGPIPE (141)
    # e a base que rodou parecia não rodada (gate de 14/09/2026, CoverPay-Backend).
    [ "$(sem_cor "$LOGDIR/$camada-base.log" | grep -cE '^[[:space:]]*(PASS|FAIL|✓|×|✔|✖|ok [0-9]+|not ok [0-9]+)[[:space:]]')" -gt 0 ] || return 2
    local falham; falham=$(suites_falhas "$LOGDIR/$camada-base.log")
    for s in "${existentes[@]}"; do
      if grep -qxF "$s" <<< "$falham"; then printf '%s\n' "$s" >> "$pre"; else printf '%s\n' "$s" >> "$novas"; fi
    done
  fi
  [ -s "$novas" ] && return 1
  return 0
}
avaliar_suite() { # $1 = camada, $2 = código de saída, $3 = log
  local camada="$1" rc="$2" log="$3" lista="$LOGDIR/$1-falhas.txt" resumo p
  resumo=$(sem_cor "$log" | grep -E '^(Test Suites|Tests):|^[[:space:]]+(Test Files|Tests)[[:space:]]|^(ℹ|#) (tests|pass|fail) [0-9]+$' | tail -3 | tr -s ' ' | paste -sd' ' - | cut -c1-160)
  if [ "$rc" -eq 0 ]; then ok "$camada: ${resumo:-verde}"; grava_recibo "$camada"; marca "$camada" ok; return; fi
  if [ "$rc" -eq 124 ]; then fail "$camada: passou do limite de $LIMITE_TESTES_MIN min (PREPUSH_LIMITE_TESTES_MIN) — resultado não vale e não é verde"; marca "$camada" bloqueado "limite de tempo"; return; fi
  # Docker inacessível derruba as suítes e derrubaria a prova na base do mesmo jeito:
  # seria "pré-existente" sem nada testado. Ambiente bloqueia com o motivo, nunca vira aviso.
  local amb
  if amb=$(node "$(nativo "$GATE_DIR/falha-de-ambiente.js")" "$(nativo "$log")" 2>/dev/null); then
    fail "$camada: bloqueio de AMBIENTE — $amb. Não é teste quebrado nem falha pré-existente; o resultado não vale (log: $log)"
    marca "$camada" bloqueado "ambiente: $amb"; return
  fi
  suites_falhas "$log" > "$lista"
  if [ ! -s "$lista" ]; then
    fail "$camada: o runner saiu com código $rc sem apontar suíte (travou, faltou memória ou não iniciou) — log: $log"
    sem_cor "$log" | grep -m4 -iE 'heap out of memory|fatal|error' | cut -c1-160 | sed 's/^/    /' >&2
    marca "$camada" bloqueado "runner saiu $rc sem suite"; return
  fi
  fail "$camada: $(wc -l < "$lista" | tr -d ' ') suíte(s) vermelha(s) — conferindo quais já falham em $REMOTE/$BASE"
  prova_base "$camada" "$lista"; p=$?
  case "$p" in
    0) warn "$camada: todas as falhas já existem em $REMOTE/$BASE (pré-existentes — citar no PR):"
       sed 's/^/    /' "$LOGDIR/$camada-preexistentes.txt" >&2
       grava_recibo "$camada-aviso" "$BASE_SHA"; cp "$LOGDIR/$camada-preexistentes.txt" "$RECIBOS/$camada-aviso.lista"
       marca "$camada" aviso "pre-existentes: $(paste -sd' ' "$LOGDIR/$camada-preexistentes.txt")" ;;
    1) fail "$camada: falha NOVA (passa em $REMOTE/$BASE ou não existe lá):"
       sed 's/^/    /' "$LOGDIR/$camada-novas.txt" >&2
       [ -s "$LOGDIR/$camada-preexistentes.txt" ] && { say "  pré-existentes:"; sed 's/^/    /' "$LOGDIR/$camada-preexistentes.txt" >&2; }
       marca "$camada" bloqueado "novas: $(paste -sd' ' "$LOGDIR/$camada-novas.txt")" ;;
    *) [ -s "$LOGDIR/$camada-base-pg-motivo.txt" ] && fail "$camada: $(cat "$LOGDIR/$camada-base-pg-motivo.txt")"
       fail "$camada: não consegui rodar a base para provar pré-existência (logs: $LOGDIR/base-wt.log, $LOGDIR/$camada-base.log)"
       sed 's/^/    /' "$lista" >&2
       marca "$camada" bloqueado "suites vermelhas; base nao avaliada" ;;
  esac
}
recibo_camada() { # reaproveita verde ou aviso pré-existente desta árvore
  if recibo_ok "$1"; then ok "$1: reaproveitando o verde desta mesma árvore (${TREE:0:7})"; marca "$1" ok "recibo"; return 0; fi
  if recibo_ok "$1-aviso" "$BASE_SHA"; then
    warn "$1: reaproveitando o resultado desta árvore e desta base — pré-existentes: $(paste -sd' ' "$RECIBOS/$1-aviso.lista" 2>/dev/null)"
    marca "$1" aviso "pre-existentes (recibo): $(paste -sd' ' "$RECIBOS/$1-aviso.lista" 2>/dev/null)"; return 0
  fi
  return 1
}

# ── Camada 2 · segredos e dados pessoais ────────────────────────────────────
if skip segredos; then marca segredos pulado "emergencia"; else
  ACHADOS=0
  if command -v gitleaks >/dev/null 2>&1; then
    if gitleaks git --no-banner --redact --exit-code 1 --log-opts="$LOG_OPTS" . >"$LOGDIR/gitleaks.log" 2>&1 \
       || gitleaks detect --no-banner --redact --exit-code 1 --log-opts="$LOG_OPTS" >"$LOGDIR/gitleaks.log" 2>&1; then
      ok "gitleaks: nenhum segredo nos commits a subir"
    else
      if grep -qiE "leaks found|Finding:" "$LOGDIR/gitleaks.log"; then
        fail "gitleaks encontrou segredo(s):"; grep -E "Finding:|File:|Line:|RuleID:" "$LOGDIR/gitleaks.log" | head -12 | sed 's/^/    /' >&2
        ACHADOS=1
      else
        warn "gitleaks falhou ao rodar ($(tail -1 "$LOGDIR/gitleaks.log")); usando varredura interna"
      fi
    fi
  else
    warn "gitleaks não instalado (winget install Gitleaks.Gitleaks / brew install gitleaks); usando varredura interna"
  fi
  ADD=$(git diff "$DIFF_RANGE" --unified=0 --no-color -- . ':(exclude)*.lock' ':(exclude)package-lock.json' ':(exclude)yarn.lock' ':(exclude)pnpm-lock.yaml' 2>/dev/null \
        | grep -E '^\+[^+]' | grep -vE '^\+\+\+' || true)
  PADROES='AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}|gho_[A-Za-z0-9]{36}|GOCSPX-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[0-9A-Za-z-]{10,}|sk-[A-Za-z0-9_-]{20,}|sk_live_[0-9a-zA-Z]{20,}|rk_live_[0-9a-zA-Z]{20,}|eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|(postgres|postgresql|mysql|mongodb(\+srv)?|redis|amqp)://[^:/@\s]+:[^@\s]{4,}@|(password|passwd|senha|secret|api[_-]?key|client[_-]?secret|token)["'"'"']?\s*[:=]\s*["'"'"'][^"'"'"'$<{ ]{8,}["'"'"']'
  HITS=$(printf '%s\n' "$ADD" | grep -nE "$PADROES" | grep -viE 'example|placeholder|dummy|xxxx|changeme|<[a-z_]+>|\$\{|process\.env|\.test\.|\.spec\.|mock' | head -10 || true)
  if [ -n "$HITS" ]; then
    fail "possíveis segredos em linhas adicionadas (padrões internos):"; printf '%s\n' "$HITS" | cut -c1-160 | sed 's/^/    /' >&2; ACHADOS=1
  fi
  ENVS=$(git diff --name-only --diff-filter=A "$DIFF_RANGE" 2>/dev/null | grep -E '(^|/)\.env(\.[a-z]+)?$' | grep -vE '\.env\.(example|sample|template)$' || true)
  if [ -n "$ENVS" ]; then fail "arquivo .env entrando no repositório: $ENVS"; ACHADOS=1; fi
  CAMINHOS=$(printf '%s\n' "$ADD" | grep -nE '(/home/|/Users/|[A-Za-z]:\\\\?Users\\\\?)[A-Za-z0-9._-]+' \
             | grep -viE '/home/(ubuntu|app|node|runner|root|ec2-user|deploy|ci|docker)\b|Users\\?(runneradmin|Public|Default|Administrator)\b|(/home/|/Users/|Users\\?)(fulano|ciclano|beltrano|usuario|username|user|nome|seu-usuario|voce|you|me|x+)\b|<[a-z_]+>|\$\{?[A-Z_]+|%[A-Z_]+%' | head -5 || true)
  if [ -n "$CAMINHOS" ]; then
    fail "caminho de máquina pessoal em linha adicionada (parametrize ou use placeholder):"; printf '%s\n' "$CAMINHOS" | cut -c1-160 | sed 's/^/    /' >&2; ACHADOS=1
  fi
  if [ "$ACHADOS" -eq 0 ]; then ok "segredos/dados pessoais: limpo"; marca segredos ok; else marca segredos bloqueado "segredo ou dado pessoal"; fi
fi

# ── Camada 3 · estático (typecheck, lint, audit) ────────────────────────────
if skip estatico; then marca estatico pulado; else
  EST_OK=1; EST_NOTA=""
  for s in typecheck type-check lint; do
    if [ "$(git config --get "prepush.$s" || true)" = "off" ]; then warn "$s desligado por git config prepush.$s"; continue; fi
    if tem_script "$s"; then
      say "${DIM}▶ $PM run $s${RST}"
      if run_script "$s" >"$LOGDIR/$s.log" 2>&1; then ok "$s"; else fail "$s falhou (log: $LOGDIR/$s.log)"; tail -15 "$LOGDIR/$s.log" | sed 's/^/    /' >&2; EST_OK=0; EST_NOTA="$EST_NOTA $s"; fi
    fi
  done
  if [ -f package.json ] && [ "$(git config --get prepush.audit || echo warn)" != "off" ]; then
    case "$PM" in pnpm) AUDIT=(pnpm audit --prod --audit-level high) ;; *) AUDIT=(npm audit --audit-level=high --omit=dev) ;; esac
    if "${AUDIT[@]}" >"$LOGDIR/audit.log" 2>&1; then ok "$PM audit (high+): limpo"
    else
      if [ "$(git config --get prepush.audit)" = "block" ]; then fail "$PM audit com vulnerabilidade high+ (prepush.audit=block)"; EST_OK=0; EST_NOTA="$EST_NOTA audit";
      else warn "$PM audit: vulnerabilidade high+ em dependência de produção (aviso; prepush.audit=block para travar)"; fi
    fi
  fi
  if command -v ruff >/dev/null 2>&1 && ls pyproject.toml setup.cfg >/dev/null 2>&1; then
    if ruff check . >"$LOGDIR/ruff.log" 2>&1; then ok "ruff"; else fail "ruff falhou"; EST_OK=0; EST_NOTA="$EST_NOTA ruff"; fi
  fi
  if [ "$EST_OK" -eq 1 ]; then marca estatico ok; else marca estatico bloqueado "$EST_NOTA"; fi
fi

# ── Camada 3b · contrato: matriz, evidência e schema (spec backend-contract-guardian §5) ─
# Liga pelo próprio repositório: existe contratos/guardiao.json na árvore que vai subir.
# Nada de lista global. Apagar o arquivo não desliga: se a base tem e HEAD não, bloqueia.
# Valida a ÁRVORE DE HEAD (git archive), não a de trabalho — é ela que sobe. Roda antes
# de sobe/testes: é barata e, no hook, um bloqueio aqui dispensa o resto.
pg_descartavel() { # $1 = rótulo (contrato|testes) · 0 pronto e migrado · 1 ambiente (sem Docker ou não subiu) · 2 migrate falhou
  local rot="${1:-contrato}"
  if [ "${#DOCKER[@]}" -eq 0 ]; then
    if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then DOCKER=(docker)
    elif command -v wsl.exe >/dev/null 2>&1 && MSYS_NO_PATHCONV=1 wsl.exe -e docker info >/dev/null 2>&1; then DOCKER=(wsl.exe -e docker)
    else return 1; fi
  fi
  PG_NOME="prepush-pg-$rot-$(basename "$ROOT" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9-\n' '-' | cut -c1-24)-$$-$(date +%s)"
  PG_PORTA=""
  for p in $(seq 55461 55490); do
    (exec 3<>/dev/tcp/127.0.0.1/"$p") 2>/dev/null && continue
    if dk run -d --name "$PG_NOME" --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=prepush -e POSTGRES_PASSWORD=prepush -e POSTGRES_DB=prepush -p "$p:5432" pgvector/pgvector:pg16 >"$LOGDIR/$rot-docker.log" 2>&1; then PG_PORTA="$p"; break; fi
    dk rm -f "$PG_NOME" >/dev/null 2>&1
  done
  [ -n "$PG_PORTA" ] || { PG_NOME=""; return 1; }
  local pronto=0
  for _ in $(seq 1 90); do
    (exec 3<>/dev/tcp/127.0.0.1/"$PG_PORTA") 2>/dev/null && dk exec "$PG_NOME" pg_isready -U prepush -d prepush >/dev/null 2>&1 && { pronto=1; break; }
    sleep 1
  done
  [ "$pronto" -eq 1 ] || return 1
  PG_URL="postgresql://prepush:prepush@localhost:$PG_PORTA/prepush"
  DATABASE_URL="$PG_URL" com_limite "$LIMITE_PASSO_MIN" X prisma migrate deploy >"$LOGDIR/$rot-migrate.log" 2>&1 || return 2
  return 0
}

if skip contrato; then marca contrato pulado "emergencia"
elif parar_cedo; then marca contrato pulado "não avaliada: bloqueio anterior"
elif ! git cat-file -e "HEAD:contratos/guardiao.json" 2>/dev/null; then
  if [ "$SEM_BASE" -eq 0 ] && git cat-file -e "$REMOTE/$BASE:contratos/guardiao.json" 2>/dev/null; then
    fail "contrato: $REMOTE/$BASE tem contratos/guardiao.json e esta branch removeu — contrato não se desliga pela branch"
    marca contrato bloqueado "contratos/guardiao.json removido"
  else
    marca contrato ok "sem contratos/guardiao.json: não se aplica a este repositório"
  fi
else
  GUARDIAO=""
  for g in "$GATE_DIR/../../backend-contract-guardian/scripts/guardiao.js" "$HOME/.claude/skills/backend-contract-guardian/scripts/guardiao.js"; do
    [ -f "$g" ] && { GUARDIAO="$g"; break; }
  done
  C_OK=1; : > "$LOGDIR/contrato.log"
  if [ -z "$GUARDIAO" ]; then
    fail "contrato: o repositório tem contratos/guardiao.json e o backend-contract-guardian não está instalado — ambiente"
    C_OK=0
  else
    EXPORT="$LOGDIR/contrato-head"; rm -rf "$EXPORT"; mkdir -p "$EXPORT"
    CAMINHOS=$(node -e '
      const { execSync } = require("child_process");
      const ler = (a) => JSON.parse(execSync(`git show HEAD:${a}`, { encoding: "utf8", maxBuffer: 50e6 }));
      const c = ler("contratos/guardiao.json"); const m = ler("contratos/matriz.json");
      const v = [...(c.controllers || []), ...(c.specs || []), c.schema, c.migracoes, ...(c.impressao_comum || []), c.borda && c.borda.arquivo,
        ...(m.linhas || []).flatMap((l) => l.arquivos || [])].filter(Boolean);
      console.log([...new Set(["contratos", ...v.map((p) => String(p).split("/")[0])])].join("\n"));' 2>>"$LOGDIR/contrato.log")
    if [ -z "$CAMINHOS" ] || ! git archive --format=tar HEAD -- $CAMINHOS 2>>"$LOGDIR/contrato.log" | tar -x -C "$EXPORT" 2>>"$LOGDIR/contrato.log"; then
      fail "contrato: não consegui exportar a árvore de HEAD para validar (log: $LOGDIR/contrato.log)"
      C_OK=0
    fi
  fi
  if [ "$C_OK" -eq 1 ]; then
    say "${DIM}▶ guardião: validar (árvore de HEAD)${RST}"
    BASE_ARGS=(); [ "$SEM_BASE" -eq 0 ] && BASE_ARGS=(--base "$REMOTE/$BASE" --git "$(nativo "$ROOT")")
    com_limite "$LIMITE_PASSO_MIN" node "$(nativo "$GUARDIAO")" validar --repo "$(nativo "$EXPORT")" ${BASE_ARGS[@]+"${BASE_ARGS[@]}"} >> "$LOGDIR/contrato.log" 2>&1; rc=$?
    case "$rc" in
      0) ;;
      1) C_OK=0 ;;
      124) fail "contrato: validar passou de $LIMITE_PASSO_MIN min — não é verde"; C_OK=0 ;;
      *) fail "contrato: o guardião quebrou ao rodar (código $rc) — não é verde"; C_OK=0 ;;
    esac
    if [ "$SEM_BASE" -eq 1 ]; then
      warn "contrato: sem base remota — migrações contra a base não avaliadas"
    elif [ "$HOOK" -eq 1 ] && [ "$C_OK" -eq 0 ]; then
      warn "contrato: schema não avaliado no hook — o validar já bloqueou o push"
    elif recibo_ok contrato-schema "$BASE_SHA"; then
      ok "contrato: schema desta árvore e desta base já conferido (recibo)"
    else
      BANCO=""; S_OK=1
      if [ -f prisma/schema.prisma ]; then
        pg_descartavel; rc=$?
        if [ "$rc" -eq 0 ]; then BANCO="$PG_URL"
        elif [ "$rc" -eq 2 ]; then fail "contrato: prisma migrate deploy falhou num banco vazio (log: $LOGDIR/contrato-migrate.log)"; S_OK=0
        else fail "contrato: Postgres descartável para o drift não subiu — ambiente"; S_OK=0; fi
      fi
      if [ "$S_OK" -eq 1 ]; then
        say "${DIM}▶ guardião: schema --base $REMOTE/$BASE${BANCO:+ + drift}${RST}"
        com_limite "$LIMITE_PASSO_MIN" node "$(nativo "$GUARDIAO")" schema --repo "$(nativo "$EXPORT")" --git "$(nativo "$ROOT")" --base "$REMOTE/$BASE" ${BANCO:+--banco "$BANCO"} >> "$LOGDIR/contrato.log" 2>&1; rc=$?
        if [ "$rc" -eq 0 ]; then grava_recibo contrato-schema "$BASE_SHA"
        else S_OK=0; [ "$rc" -eq 124 ] && fail "contrato: schema passou de $LIMITE_PASSO_MIN min — não é verde"; fi
      fi
      # o banco do drift sai já: a integração sobe o dela depois
      if [ -n "$PG_NOME" ]; then dk rm -f "$PG_NOME" >/dev/null 2>&1; PG_NOME=""; PG_URL=""; fi
      [ "$S_OK" -eq 1 ] || C_OK=0
    fi
  fi
  if [ "$C_OK" -eq 1 ]; then
    N_AV=$(grep -c '^⚠' "$LOGDIR/contrato.log" 2>/dev/null || true); N_AV=${N_AV:-0}
    ok "contrato: $(grep -oE 'linhas \{[^}]*\}' "$LOGDIR/contrato.log" | head -1) · avisos $N_AV"
    if [ "$N_AV" -gt 0 ]; then
      warn "contrato: avisos do guardião (não bloqueiam e ficam no resumo):"
      grep '^⚠' "$LOGDIR/contrato.log" | head -12 | cut -c1-200 | sed 's/^/    /' >&2
      marca contrato aviso "$N_AV aviso(s) — $LOGDIR/contrato.log"
    else
      marca contrato ok
    fi
  else
    fail "contrato: bloqueado (log: $LOGDIR/contrato.log)"
    grep -E '^✖' "$LOGDIR/contrato.log" | head -15 | cut -c1-220 | sed 's/^/    /' >&2
    marca contrato bloqueado "ver $LOGDIR/contrato.log"
  fi
fi

# ── Camada 4 · sobe (build + DI) ────────────────────────────────────────────
# Erro de DI do Nest passa em tsc, build e teste unitário; só aparece no boot.
if skip sobe; then marca sobe pulado "emergencia"
elif parar_cedo; then marca sobe pulado "não avaliada: bloqueio anterior"
elif [ "$PERFIL" = generico ]; then marca sobe ok "perfil generico: sem build/boot conhecido"
elif recibo_ok sobe; then ok "sobe: reaproveitando o verde desta mesma árvore (${TREE:0:7})"; marca sobe ok "recibo"
else
  SOBE_OK=1
  if [ "$PERFIL" = nest ] && [ -f prisma/schema.prisma ]; then
    say "${DIM}▶ prisma generate${RST}"
    com_limite "$LIMITE_PASSO_MIN" X prisma generate >"$LOGDIR/sobe-prisma.log" 2>&1 || { fail "prisma generate falhou (log: $LOGDIR/sobe-prisma.log)"; tail -8 "$LOGDIR/sobe-prisma.log" | sed 's/^/    /' >&2; SOBE_OK=0; }
  fi
  if [ "$SOBE_OK" -eq 1 ]; then
    if tem_script build; then
      say "${DIM}▶ $PM run build${RST}"
      com_limite "$LIMITE_PASSO_MIN" run_script build >"$LOGDIR/sobe-build.log" 2>&1 || { fail "build falhou ou passou de $LIMITE_PASSO_MIN min (log: $LOGDIR/sobe-build.log)"; tail -15 "$LOGDIR/sobe-build.log" | sed 's/^/    /' >&2; SOBE_OK=0; }
    else
      fail "perfil $PERFIL sem script build no package.json"; SOBE_OK=0
    fi
  fi
  if [ "$SOBE_OK" -eq 1 ] && [ "$PERFIL" = nest ]; then
    if [ -f .github/scripts/verificar-di.js ]; then DI=(node .github/scripts/verificar-di.js); else DI=(node "$(nativo "$GATE_DIR/verificar-di-nest.js")" "$(nativo "$ROOT")"); fi
    say "${DIM}▶ DI do Nest: ${DI[*]}${RST}"
    if com_limite "$LIMITE_PASSO_MIN" "${DI[@]}" >"$LOGDIR/sobe-di.log" 2>&1; then ok "DI: $(grep -E '^DI ok' "$LOGDIR/sobe-di.log" | sed 's/^DI ok: //' | paste -sd' ' -)"
    else
      fail "DI QUEBRADO — a aplicação não sobe:"
      grep -E 'DI QUEBRADO|resolve dependencies|Error' "$LOGDIR/sobe-di.log" | head -6 | cut -c1-220 | sed 's/^/    /' >&2
      SOBE_OK=0
    fi
  fi
  if [ "$SOBE_OK" -eq 1 ]; then ok "sobe: build$([ "$PERFIL" = nest ] && echo ' + DI') verde"; grava_recibo sobe; marca sobe ok
  else marca sobe bloqueado "ver $LOGDIR/sobe-*.log"; fi
fi

# ── Camada 5 · testes ───────────────────────────────────────────────────────
if skip testes; then marca testes pulado "emergencia"
elif parar_cedo; then marca testes pulado "não avaliada: bloqueio anterior"
elif [ "$PERFIL" = nest ] || [ "$PERFIL" = vite ]; then
  TCFG=$(git config --get prepush.testcmd || git config --get hooks.testcmd || true)
  [ -n "$TCFG" ] && warn "prepush.testcmd/hooks.testcmd ignorado no perfil $PERFIL ('$TCFG'): a régua é do gate"
  if [ "$VITE_RUNNER" = nenhum ]; then
    fail "testes: perfil vite sem vitest e sem script test no package.json — não há suíte para rodar"
    marca testes bloqueado "perfil vite sem vitest e sem script test"
  elif ! recibo_camada testes; then
    # v1.23.2: *.pg.test.ts precisam de TESTES_PG_URL. Sem ela no ambiente, sobe um Postgres
    # descartável migrado só para esta camada (HEAD e base). Sem banco possível, as .pg saem da
    # execução, ficam listadas como NÃO VERIFICÁVEIS e a camada bloqueia: nunca verde, sem recibo.
    PG_SUITES=""; PG_TESTES=0; PG_AMB=0; PG_FALTA=""; PG_FALTA_NOTA=""
    [ "$PERFIL" = nest ] && PG_SUITES=$(git ls-files '*.pg.test.ts')
    N_PG=$(printf '%s\n' "$PG_SUITES" | grep -c . || true)
    if [ -n "$PG_SUITES" ] && [ -n "${TESTES_PG_URL:-}" ]; then
      # URL do ambiente: só vale se responder. Banco desligado faria HEAD e base falharem iguais
      # e as .pg virariam "pré-existentes" sem nada testado.
      PG_H=$(printf '%s' "$TESTES_PG_URL" | sed -E 's#^[a-zA-Z+]+://([^@/]*@)?([^:/?]+).*#\2#')
      PG_P=$(printf '%s' "$TESTES_PG_URL" | sed -nE 's#^[a-zA-Z+]+://([^@/]*@)?[^:/?]+:([0-9]+).*#\2#p'); PG_P=${PG_P:-5432}
      if url_responde "$TESTES_PG_URL"; then
        PG_AMB=1
        say "${DIM}▶ suítes .pg ($N_PG): TESTES_PG_URL do ambiente ($PG_H:$PG_P responde; migração por conta de quem exportou; a base ganha database próprio)${RST}"
      else
        PG_FALTA="TESTES_PG_URL do ambiente não responde em $PG_H:$PG_P — ambiente"; PG_FALTA_NOTA="ambiente: TESTES_PG_URL sem resposta"
      fi
    elif [ -n "$PG_SUITES" ] && [ ! -f prisma/schema.prisma ]; then
      PG_FALTA="sem prisma/schema.prisma o gate não sabe migrar o banco descartável — ambiente"; PG_FALTA_NOTA="ambiente: banco sem migracao conhecida"
    elif [ -n "$PG_SUITES" ]; then
      pg_descartavel testes; rc=$?
      case "$rc" in
        0) export TESTES_PG_URL="$PG_URL"; PG_TESTES=1
           say "${DIM}▶ suítes .pg ($N_PG): Postgres descartável $PG_NOME em localhost:$PG_PORTA, migrado (HEAD; a base ganha o dela)${RST}" ;;
        2) PG_FALTA="prisma migrate deploy falhou no Postgres descartável (log: $LOGDIR/testes-migrate.log)"; PG_FALTA_NOTA="migrate falhou" ;;
        *) PG_FALTA="sem Docker (nem no PATH nem via wsl.exe) ou o Postgres descartável não subiu — ambiente"; PG_FALTA_NOTA="ambiente: sem banco" ;;
      esac
    fi
    if [ -n "$PG_FALTA" ]; then
      unset TESTES_PG_URL
      IGNORA_UNIT='\.integration\.test\.ts$|\.pg\.test\.ts$'
      [ -n "$PG_NOME" ] && { dk rm -f "$PG_NOME" >/dev/null 2>&1; PG_NOME=""; PG_URL=""; }
    fi
    say "${DIM}▶ suíte completa: $(desc_unit)${PG_FALTA:+ e sem *.pg.test.ts (sem banco)}${RST}"
    rodar_unit "$ROOT" > "$LOGDIR/testes.log" 2>&1; RC=$?
    if [ "$PG_TESTES" -eq 1 ] && ! pg_vivo "$PG_NOME"; then
      fail "testes: o Postgres descartável das .pg caiu durante a suíte — ambiente. Resultado não vale."
      marca testes bloqueado "ambiente: banco das .pg caiu"
    else
      avaliar_suite testes "$RC" "$LOGDIR/testes.log"
    fi
    if [ -n "$PG_FALTA" ]; then
      rm -f "$RECIBOS/testes" "$RECIBOS/testes-aviso" "$RECIBOS/testes-aviso.lista"
      printf '%s\n' "$PG_SUITES" > "$LOGDIR/testes-pg-nao-verificaveis.txt"
      fail "testes: $N_PG suíte(s) .pg NÃO VERIFICÁVEIS — $PG_FALTA. Não é verde nem falha pré-existente:"
      sed 's/^/    /' "$LOGDIR/testes-pg-nao-verificaveis.txt" >&2
      PG_NOTA="$PG_FALTA_NOTA; .pg nao verificaveis: $(paste -sd' ' "$LOGDIR/testes-pg-nao-verificaveis.txt")"
      if [ "$(st testes)" = ok ]; then marca testes bloqueado "$PG_NOTA"; else marca testes bloqueado "$(nota testes); $PG_NOTA"; fi
    fi
    if [ "$PG_TESTES" -eq 1 ]; then
      unset TESTES_PG_URL
      [ -n "$PG_NOME" ] && dk rm -f "$PG_NOME" >/dev/null 2>&1
      PG_NOME=""; PG_URL=""; PG_TESTES=0
    fi
  fi
else
  TEST_CMD=$(git config --get prepush.testcmd || git config --get hooks.testcmd || true)
  if [ -z "$TEST_CMD" ]; then
    if tem_script test; then TEST_CMD="$PM test";
    elif [ -f pytest.ini ] || [ -f conftest.py ] || grep -qs "\[tool.pytest" pyproject.toml; then TEST_CMD="pytest -q";
    elif [ -f go.mod ]; then TEST_CMD="go test ./..."; fi
  fi
  if [ -z "$TEST_CMD" ]; then
    warn "nenhum comando de teste (git config prepush.testcmd \"...\")"; marca testes pulado "sem comando"
  elif recibo_ok testes; then
    ok "testes: reaproveitando o verde desta mesma árvore (${TREE:0:7})"; marca testes ok "recibo"
  else
    say "${DIM}▶ $TEST_CMD${RST}"
    com_limite "$LIMITE_TESTES_MIN" bash -c "$TEST_CMD" >"$LOGDIR/testes.log" 2>&1; RC_GEN=$?
    if [ "$RC_GEN" -eq 0 ]; then
      ok "testes: $( { grep -E '^Tests:|passed|passing|ok ' "$LOGDIR/testes.log" | tail -1; } | tr -s ' ' | cut -c1-100)"
      grava_recibo testes; marca testes ok
    else
      if [ "$RC_GEN" -eq 124 ]; then fail "testes: passou do limite de $LIMITE_TESTES_MIN min — não é verde (log: $LOGDIR/testes.log)"; else fail "testes falharam com código $RC_GEN (log: $LOGDIR/testes.log)"; fi
      grep -E '^(FAIL|ERROR)|●.*›|^Tests:|^Test Suites:|FAILED|Error:' "$LOGDIR/testes.log" | head -20 | sed 's/^/    /' >&2
      marca testes bloqueado "ver $LOGDIR/testes.log"
    fi
  fi
fi

# ── Camada 6 · integração contra Postgres descartável (spec §4.4) ───────────
TEM_INTEG=0
[ "$PERFIL" = nest ] && [ -f prisma/schema.prisma ] && [ -n "$(git ls-files '*.integration.test.ts' | head -1)" ] && TEM_INTEG=1
if skip integracao; then marca integracao pulado "emergencia"
elif parar_cedo; then marca integracao pulado "não avaliada: bloqueio anterior"
elif [ "$TEM_INTEG" -eq 0 ]; then marca integracao ok "sem suites de integracao"
elif recibo_camada integracao; then :
else
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then DOCKER=(docker)
  elif command -v wsl.exe >/dev/null 2>&1 && MSYS_NO_PATHCONV=1 wsl.exe -e docker info >/dev/null 2>&1; then DOCKER=(wsl.exe -e docker)
  fi
  if [ "${#DOCKER[@]}" -eq 0 ]; then
    fail "integração: sem Docker (nem no PATH nem via wsl.exe) — ambiente. Suba o Docker e rode de novo."
    marca integracao bloqueado "ambiente: sem docker"
  else
    # Nome único por execução: dois gates do mesmo repo (o /prepush e o hook, ou duas
    # rodadas) com nome fixo derrubam o banco um do outro — visto na medição de 13/09/2026.
    PG_NOME="prepush-pg-$(basename "$ROOT" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9-\n' '-' | cut -c1-30)-$$-$(date +%s)"
    # sobras paradas de execuções anteriores (as que estão rodando ficam)
    dk ps -a --filter "name=prepush-pg-" --filter "status=exited" --filter "status=created" -q 2>/dev/null | while read -r id; do dk rm -f "$id" >/dev/null 2>&1; done
    PG_PORTA=""
    for p in $(seq 55433 55460); do
      (exec 3<>/dev/tcp/127.0.0.1/"$p") 2>/dev/null && continue
      if dk run -d --name "$PG_NOME" --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=prepush -e POSTGRES_PASSWORD=prepush -e POSTGRES_DB=prepush -p "$p:5432" pgvector/pgvector:pg16 >"$LOGDIR/integracao-docker.log" 2>&1; then PG_PORTA="$p"; break; fi
      dk rm -f "$PG_NOME" >/dev/null 2>&1
    done
    pg_ok() { (exec 3<>/dev/tcp/127.0.0.1/"$PG_PORTA") 2>/dev/null && dk exec "$PG_NOME" pg_isready -U prepush -d prepush >/dev/null 2>&1; }
    PRONTO=0
    if [ -n "$PG_PORTA" ]; then
      say "${DIM}▶ Postgres descartável $PG_NOME em localhost:$PG_PORTA${RST}"
      for _ in $(seq 1 90); do pg_ok && { PRONTO=1; break; }; sleep 1; done
    fi
    if [ "$PRONTO" -eq 0 ]; then
      fail "integração: o Postgres descartável não ficou pronto em localhost:${PG_PORTA:-?} — ambiente"
      { tail -3 "$LOGDIR/integracao-docker.log"; dk logs --tail 8 "$PG_NOME"; } 2>&1 | cut -c1-200 | sed 's/^/    /' >&2
      marca integracao bloqueado "ambiente: postgres nao subiu"
    else
      PG_URL="postgresql://prepush:prepush@localhost:$PG_PORTA/prepush"
      # Testcontainers no Node do Windows não enxerga o Docker do WSL pelo wsl.exe. Se o dockerd
      # do WSL já escuta no loopback (tcp://127.0.0.1:2375), usa só neste gate. Não configura
      # nada no Docker; sem essa porta, as suítes caem no bloqueio de ambiente.
      if [ -z "${DOCKER_HOST:-}" ] && [ "${DOCKER[0]}" = "wsl.exe" ] && [ "$(curl -s --max-time 3 http://127.0.0.1:2375/_ping 2>/dev/null)" = "OK" ]; then
        export DOCKER_HOST=tcp://127.0.0.1:2375
        say "${DIM}▶ Testcontainers: Docker do WSL em tcp://127.0.0.1:2375 (loopback), só no ambiente deste gate${RST}"
      fi
      say "${DIM}▶ prisma migrate deploy${RST}"
      if ! DATABASE_URL="$PG_URL" com_limite "$LIMITE_PASSO_MIN" X prisma migrate deploy >"$LOGDIR/integracao-migrate.log" 2>&1; then
        if pg_ok; then
          fail "integração: prisma migrate deploy falhou num banco vazio — migration quebrada (log: $LOGDIR/integracao-migrate.log)"
          tail -12 "$LOGDIR/integracao-migrate.log" | sed 's/^/    /' >&2
          marca integracao bloqueado "migrate falhou"
        else
          fail "integração: o banco caiu durante o migrate — ambiente"; dk logs --tail 8 "$PG_NOME" 2>&1 | sed 's/^/    /' >&2
          marca integracao bloqueado "ambiente: banco caiu"
        fi
      else
        : > "$LOGDIR/integracao.log"; RC=0; CAIU=0
        for i in $(seq 1 "$INTEG_SHARDS"); do
          pg_ok || { CAIU=1; break; }
          say "${DIM}▶ jest *.integration.test.ts — shard $i/$INTEG_SHARDS${RST}"
          printf '### shard %s/%s\n' "$i" "$INTEG_SHARDS" >> "$LOGDIR/integracao.log"
          rodar_integ "$ROOT" --testPathPattern '\.integration\.test\.ts$' --shard="$i/$INTEG_SHARDS" >> "$LOGDIR/integracao.log" 2>&1 || RC=1
        done
        if [ "$CAIU" -eq 1 ] || ! pg_ok; then
          fail "integração: o banco caiu no meio da suíte — ambiente (WSL/Docker reiniciou?). Resultado não vale."
          dk logs --tail 8 "$PG_NOME" 2>&1 | sed 's/^/    /' >&2
          marca integracao bloqueado "ambiente: banco caiu"
        else
          avaliar_suite integracao "$RC" "$LOGDIR/integracao.log"
        fi
      fi
    fi
  fi
fi

# ── Camada 7 · colisão com o trabalho de outras pessoas (spec §4.8) ─────────
if skip colisao || [ "$SEM_BASE" -eq 1 ]; then marca colisao pulado; else
  MEUS=$(git diff --name-only "$DIFF_RANGE" 2>/dev/null | sort -u)
  EU=$( { git config user.email; git log --format='%ae' "$REMOTE/$BASE..HEAD"; } 2>/dev/null | tr 'A-Z' 'a-z' | sort -u | paste -sd'|' -)
  git log --since="14 days ago" --no-merges --format='@@%h|%an|%ae' --name-only "$REMOTE/$BASE" 2>/dev/null \
    | awk -v eu="$EU" 'BEGIN{n=split(eu,a,"|"); for(i=1;i<=n;i++) me[a[i]]=1}
        /^@@/{split(substr($0,3),c,"|"); h=c[1]; nome=c[2]; outro=!(tolower(c[3]) in me); next}
        NF && outro {print $0 "\t" nome " (" h ")"}' > "$LOGDIR/colisao-base.txt"
  printf '%s\n' "$MEUS" | awk -F'\t' 'NR==FNR{if($0!="")m[$0]=1;next} ($1 in m){if(c[$1]++<3)print}' - "$LOGDIR/colisao-base.txt" > "$LOGDIR/colisao.txt"
  N_COL=$(cut -f1 "$LOGDIR/colisao.txt" | sort -u | grep -c . || true)
  if [ "${N_COL:-0}" -eq 0 ]; then
    ok "colisão: nenhum arquivo desta branch mudou em $REMOTE/$BASE por outra pessoa nos últimos 14 dias"; marca colisao ok
  else
    warn "colisão: $N_COL arquivo(s) desta branch também mudaram em $REMOTE/$BASE por outra pessoa (14 dias) — cite no PR e chame o autor para revisar:"
    sed 's/\t/  ←  /' "$LOGDIR/colisao.txt" | head -20 | sed 's/^/    /' >&2
    marca colisao aviso "$N_COL arquivo(s): $LOGDIR/colisao.txt"
  fi
fi

# ── Camada 8 · cobertura da mudança (informativa) ───────────────────────────
if skip cobertura; then marca cobertura pulado; else
  SEM_TESTE=""
  for f in $(git diff --name-only "$DIFF_RANGE" 2>/dev/null | grep -E '\.(ts|tsx|js|jsx|py|go)$' | grep -vE '(\.test\.|\.spec\.|_test\.|/tests?/|/__tests__/|\.d\.ts$|\.config\.|/migrations?/|/prisma/)'); do
    b=$(basename "$f"); stem="${b%.*}"; d=$(dirname "$f")
    if ! grep -qE "(^|/)${stem}[._-]?(test|spec|unit\.test|integration\.test)\.[a-z]+$|(^|/)test_${stem}\.py$" <<< "$(git ls-files "$d")" \
       && ! git grep -qlE "from ['\"]\./${stem}['\"]|from ['\"]\.\./[^'\"]*${stem}['\"]|${stem}" -- "$d/*.test.*" "$d/*.spec.*" "$d/__tests__/*" "$d/tests/*" 2>/dev/null; then
      SEM_TESTE="$SEM_TESTE $f"
    fi
  done
  if [ -z "$SEM_TESTE" ]; then ok "cobertura da mudança: todo arquivo alterado tem teste vizinho"; marca cobertura ok
  else warn "arquivos alterados SEM teste vizinho (a skill decide se gera):"; for f in $SEM_TESTE; do say "    $f"; done; marca cobertura aviso "$SEM_TESTE"; fi
  if [ -f "$ROOT/.harness/tools/cbm.js" ] && [ "$SEM_BASE" -eq 0 ] && command -v node >/dev/null 2>&1; then
    CBM_OUT=$(cd "$ROOT" && node .harness/tools/cbm.js impact --base "$REMOTE/$BASE" 2>/dev/null) && {
      say "  raio de impacto (cbm.js impact · $REMOTE/$BASE):"
      printf '%s\n' "$CBM_OUT" | grep -E '^(changed_files|seed_symbols|impacted_total|impacted_modules):|^  [a-zA-Z0-9_./-]+ [0-9]+$' | sed 's/^/    /' >&2
      printf '%s\n' "$CBM_OUT" > "$LOGDIR/impacto.txt" 2>/dev/null
    }
  fi
fi

# ── Resumo ──────────────────────────────────────────────────────────────────
say ""; say "${BLD}resumo · prepush $GATE_VERSAO · perfil $PERFIL · árvore ${TREE:0:7}${RST}"
for k in $CAMADAS; do
  s_=$(st "$k"); [ -n "$s_" ] || s_='?'
  printf '  %-11s %-10s %s\n' "$k" "$s_" "$(nota "$k" | cut -c1-160)" >&2
done
[ -n "$PULA_OBRIG" ] && say "${RED}  EMERGÊNCIA registrada:$PULA_OBRIG — $PREPUSH_EMERGENCIA${RST}"
say "${DIM}  logs: $LOGDIR${RST}"
if [ -n "$JSON" ]; then
  {
    printf '{"versao":"%s","repo":"%s","perfil":"%s","branch":"%s","base":"%s/%s","arvore":"%s","commits":%s,"emergencia":"%s","camadas":{' \
      "$GATE_VERSAO" "$(basename "$ROOT")" "$PERFIL" "$BRANCH" "$REMOTE" "$BASE" "$TREE" "$N_OUT" "$(printf '%s' "${PULA_OBRIG# }" | tr -d '"')"
    first=1; for k in $CAMADAS; do
      [ $first -eq 0 ] && printf ','; first=0
      printf '"%s":{"status":"%s","nota":"%s"}' "$k" "$(st "$k")" "$(nota "$k" | tr -d '"\n\\' | cut -c1-300)"
    done
    printf '},"resultado":"%s","logs":"%s"}\n' "$([ $BLOQUEADO -eq 0 ] && echo ok || echo bloqueado)" "$LOGDIR"
  } >"$JSON"
fi
if [ "$BLOQUEADO" -eq 0 ]; then say "${GRN}${BLD}gate mecânico verde${RST}"; echo "PREPUSH_RESULT=ok"; exit 0
else say "${RED}${BLD}gate mecânico BLOQUEADO${RST}"; echo "PREPUSH_RESULT=bloqueado"; exit 1; fi
