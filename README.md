# Hermes Companion

Open source mobile companion for [Hermes Agent](https://github.com/NousResearch/hermes-agent),
with a self-hosted panel running on the personal VPS.

## Credits

[Hermes Agent](https://github.com/NousResearch/hermes-agent) is created and maintained by
[Nous Research](https://nousresearch.com), licensed under MIT. This repository (Hermes
Companion — the mobile app, connector and self-hosted panel deploy) is an independent
project by Play Hard Studio, **not officially affiliated with Nous Research**. It only
connects to an already-running Hermes Agent instance; it does not bundle, fork, or
redistribute Nous Research's code (the `deploy/agent` Dockerfile clones their upstream
repo at build time and keeps their original LICENSE inside the resulting image).

## Targets

- Mobile app: Expo, iOS, Android and web.
- Public panel (personal instance, admin only): `https://hermes.playhard.app.br`
- Dashboard/API internal service: `hermes-dashboard:9119`, proxied behind Basic Auth.

The app itself is P2P by design: it talks directly to whichever Hermes Agent
the user pairs with (own VPS, home server, laptop) through the connector's
outbound tunnel — never through PlayHard infrastructure. There is no shared
"agent gateway"; keeping our own infra footprint at zero (or as close to it
as possible) is intentional, not a gap to fill in.

## Local app

```bash
npm install
npm run ios
npm run android
npm run web
npm run lint
```

The app starts with configurable URLs so community users can connect to their own Hermes Agent instances instead of being locked to PlayHard infrastructure.

## Agent deploy

The deploy lives in `deploy/agent`.

```bash
cd deploy/agent
cp .env.example .env
docker compose up -d --build
```

The production VPS keeps the real `.env`, `.htpasswd` and panel password outside Git.

## Security notes

- The dashboard is dangerous to expose directly because it can surface local agent state and secrets.
- The public panel hostname must go through the `panel-proxy` Basic Auth service.
- Agent and dashboard tokens are generated into the VPS `.env`, not committed.
- The migrated Hermes volume contains user configuration, sessions and auth state; handle it as sensitive data.
