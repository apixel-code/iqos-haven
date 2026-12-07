# 0122 — Host hardening and CSP in report-only mode

- Status: Accepted
- Date: 2026-12-07
- Decided by: Marina (asked to fix the items of the security report of 2026-11-16)

## Context

The security report of 2026-11-16 listed: no HSTS on store and admin, nginx version in the `Server` header, SSH `X11Forwarding yes`, a leftover `worker.env.bak` with secrets, an open staging admin, no Content-Security-Policy, and pending kernel/libc updates that need a reboot.

## Decision

- **nginx (both environments, one file):** `infra/vps/nginx-hardening.conf` installed as `/etc/nginx/conf.d/ih-hardening.conf`: `server_tokens off` and `Strict-Transport-Security: max-age=31536000` on every host (store, admin, media, www, staging). No `includeSubDomains` or `preload`: other subdomains of the client's domain are not ours to commit. It relies on the rendered sites setting no `add_header` of their own.
- **SSH:** `X11Forwarding no` in `/etc/ssh/sshd_config.d/00-ih-hardening.conf` (key-only root login already there).
- **Secrets:** `/opt/iqos-production/env/worker.env.bak` (an older copy of `worker.env`) deleted.
- **Staging admin:** nginx basic auth on `admin-staging.iqoshaven.com` (user `staging`, password in `/root/ih-staging-admin-basic-auth.txt` on the server), `/health` left open for `deploy.sh`. Production admin is unchanged: it has its own sign-in, rate limits and audit.
- **CSP report-only:** storefront and admin send `Content-Security-Policy-Report-Only` from `next.config.ts`. The storefront allows Google Tag Manager / Analytics as its only third parties; both allow images from any HTTPS host because the signed media host differs per environment; inline scripts are allowed (age gate, Next.js, GTM snippet). Nothing is blocked; violations show in the browser console. No report endpoint is collected.
- **Reboot** for the new kernel and libc: a separate, announced step because the store is down for 1–2 minutes.

## Consequences

- HSTS is cached by browsers for a year: the hosts must keep valid certificates (certbot renews them).
- Enforcing the CSP (switching the header name) comes after the console shows no violations on the main pages, ideally with nonces instead of `'unsafe-inline'`.
- A new server repeats these steps (runbook production.md, staging.md).
