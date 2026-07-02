# Hermes

Open source mobile companion for Hermes Agent, with a self-hosted panel running on the personal VPS.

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
