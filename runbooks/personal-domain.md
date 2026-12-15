# Personal domain: Cloudflare Registrar, Pages, tailnet-only subdomains

One domain for a public personal page, plus subdomains that resolve only inside the tailnet
(homelab, dashboards). Cloudflare holds the registration, the DNS and the static page host.
The wildcard cert comes from Let's Encrypt over DNS-01: no tailnet host is ever exposed.

Steps marked (owner) are the owner's. Agents never buy, deploy, push or change DNS.

## 1. Domain (owner)
1. Cloudflare dashboard, Domain Registration, Register Domains. Search the name. `.dev` is HSTS-preloaded (HTTPS only, fine here).
2. Buy it. Cloudflare Registrar sells at cost and the zone lands on Cloudflare DNS at once.
3. Proof: `dig +short NS <domain>` returns two `*.ns.cloudflare.com` servers.

## 2. Page on Cloudflare Pages
1. The page lives in its own repo (static HTML or a static build). Build output folder: `dist/` or the repo root.
2. (owner) Workers & Pages, Create, Pages, connect the GitHub repo. Production branch `main`. Empty build command for plain HTML.
3. (owner) Custom domains: add the apex `<domain>` and `www.<domain>`. Cloudflare adds the records itself.
4. Proof: `curl -sI https://<domain> | head -1` returns `HTTP/2 200`.

Every push to `main` redeploys. Branch pushes get preview URLs on `*.pages.dev`.

## 3. Tailnet-only subdomain
The record points at a tailnet address (100.x CGNAT range). Public DNS answers; the address is unreachable outside the tailnet.

1. (owner) DNS: add `A <name>.<domain> -> <tailnet IPv4 of the host>`, proxy status **DNS only** (grey cloud). A proxied record cannot reach a tailnet IP.
   For several services: `A *.lab.<domain> -> <host tailnet IP>` and one reverse proxy on the host.
2. (owner) My Profile, API Tokens, Create Token, template "Edit zone DNS", scoped to this zone only. Store it with `crow secret` (runbooks/service-tokens.md), never in chat.
3. On the host, issue the wildcard cert over DNS-01. Caddy example (built with the `caddy-dns/cloudflare` module):

   ```
   *.lab.<domain> {
       tls {
           dns cloudflare {env.CF_API_TOKEN}
       }
       @app host app.lab.<domain>
       reverse_proxy @app 127.0.0.1:8080
   }
   ```

   certbot equivalent: `certbot certonly --dns-cloudflare --dns-cloudflare-credentials /etc/letsencrypt/cf.ini -d '*.lab.<domain>'` (credentials file mode 600).
4. Proof, from a tailnet device: `curl -sI https://app.lab.<domain>` returns 200 with a valid chain. From outside the tailnet the same call times out.

## Notes
- Certificate Transparency logs publish every cert name. A wildcard keeps the individual subdomain names out of them.
- MagicDNS names (`host.<tailnet>.ts.net`) keep working alongside. The custom domain gives stable, readable names.
- Homelab server setup belongs to the homelab repo.
