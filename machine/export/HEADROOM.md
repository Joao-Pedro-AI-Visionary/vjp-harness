# Headroom — Compressor de Contexto (opt-in)

**Uso**: um proxy **compartilhado** na porta 8790. Originais em cache local (`headroom_retrieve`).

Off por padrão. Não use `headroom wrap` por sessão (dois proxies = RAM dobrada).

## Windows nativo

```powershell
~\.harness\machine\windows\vjp-headroom.ps1 start   # opt-in, um processo
~\.harness\machine\windows\vjp-cch.ps1              # reutiliza :8790; senão claude puro
```

## Regras

- `HEADROOM_BEACON=off` (telemetria vem ligada).
- Porta 8790.
- Sem Headroom no ar, `vjp-cch.ps1` segue sem compressão.
- Wrap por sessão só com `VJP_HEADROOM_WRAP=1` (não use na máquina de 32 GB).
