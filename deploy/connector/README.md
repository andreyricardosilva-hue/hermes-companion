# Hermes Connector

O **conector** é o lado-cliente do app **Hermes Companion**. Ele roda na máquina
onde **o seu próprio Hermes** já está instalado (PC pessoal, servidor caseiro ou
VPS) e faz a ponte entre ele e o app no celular — **sem login em servidor nenhum
e sem nada rodando em infraestrutura de terceiros além do túnel**.

O que ele faz:

1. **Liga o API server oficial do Hermes** (`API_SERVER_ENABLED=true` no
   `~/.hermes/.env`) e gera uma **chave forte** (`API_SERVER_KEY`) se ainda não
   existir. É **idempotente**: nunca sobrescreve uma chave forte já existente.
2. **Sobe um túnel de saída** com [`cloudflared`](https://github.com/cloudflare/cloudflared)
   (quick tunnel — **sem conta, sem login**), expondo `127.0.0.1:8642` numa URL
   `https://*.trycloudflare.com` com TLS válido.
3. **Mostra um QR de pareamento** (deep link `hermes-agent://pair?...`) com a URL
   e a chave. Você escaneia no app → conectado.

```
 App (celular) ──HTTPS+SSE, Bearer key──► https://xxxx.trycloudflare.com
                                                  │   (túnel cloudflared)
                                          127.0.0.1:8642  ·  hermes gateway
```

## Uso

**macOS / Linux**

```bash
./install.sh                 # túnel anônimo + QR
./install.sh --install-service   # mantém o túnel no ar no boot
./install.sh --named         # instruções pra URL fixa (sua conta Cloudflare grátis)
```

**Windows (PowerShell)**

```powershell
./install.ps1
./install.ps1 -InstallService
```

Pré-requisitos: o **Hermes já instalado** (o comando `hermes`), e `curl`/`tar`.
No macOS/Linux, `qrencode` (opcional) desenha o QR no terminal — sem ele, o
script imprime a URL + chave pra você inserir manualmente no app.

## URL fixa vs anônima

- **Anônima (padrão):** zero conta. **Mas** a URL `*.trycloudflare.com` **muda
  quando a máquina reinicia** → re-escaneie o QR.
- **Fixa (`--named`):** usa a **sua** conta Cloudflare grátis (`cloudflared tunnel
  login`) pra ter um hostname estável que sobrevive a reboots. Não é login no
  nosso app nem na nossa infra — é a sua própria conta.

## ⚠️ Segurança (leia)

- O endpoint exposto **dá acesso ao seu agente Hermes** (que pode rodar comandos
  no seu computador). A `API_SERVER_KEY` é o que protege isso.
- **Trate o QR / a chave como segredo.** Quem tiver acesso a eles controla o seu
  Hermes.
- O API server escuta só em `127.0.0.1`; **só o túnel** o alcança de fora.
- Roadmap: **E2E com cert-pinning** (fingerprint no QR) pra tirar o provedor do
  túnel do caminho — ver o plano do projeto.

## Distribuição

Estes scripts são servidos a partir da página do app (no site). O fluxo típico é
um one-liner:

```bash
curl -fsSL https://<host>/connector/install.sh | bash
```

Uma evolução futura (M5) empacota isto como um **app de bandeja assinado**
(Win/Mac) com binário Go + `cloudflared` embarcado, pra quem prefere GUI.
