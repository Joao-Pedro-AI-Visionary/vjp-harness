# Arquivo — agenthermes

Importado de `github.com/Joao-Pedro-AI-Visionary/agenthermes` (repo privado, a ser apagado) em 2026-12-13, via API GitHub autenticada do dono. `git clone` HTTPS anônimo deu 404; a leitura por API funcionou.

**Não entra no always-on do harness** (não instala skills globais — RAM/contexto). Consulta sob demanda.

## O que entrou

| Item | Por quê |
|---|---|
| `MEMORY.md` | Memória operacional do Hermes (CoverPay, fluxos git, limites) |
| `USER.md` | Perfil do João no Hermes |
| `skills/pc-control/SKILL.md` | Acesso ao PC Windows (agora nativo, não Railway/WSL) |
| `skills/output-skill/SKILL.md` | Saída completa, sem placeholder |
| `skills/emil-design-eng/SKILL.md` | Filosofia de motion/UI que o harness não tinha |

## O que não foi copiado (de propósito)

- `impeccable` — já vem de `skills-terceiros` no harness.
- `imagegen-*`, `image-to-code` — job de GPU; janela de GPU, um por vez.
- `brandkit`, `brutalist`, `minimalist`, `soft-skill`, `taste-skill`, `gpt-tasteskill`, `redesign-skill`, `stitch-skill` — pacotes de estética; o harness já tem `frontend-design` + `ui-ux-pro-max`. Recuperar do git do agenthermes se ainda existir.

Dockerfile / Coolify / Railway do Hermes **não** foram importados (daemons opt-in; Hermes off por padrão).
