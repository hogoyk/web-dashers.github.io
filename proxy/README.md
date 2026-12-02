# Private GD server proxy (Vercel project `wd-rs-gd`)

Serves the Rust build at `/rs/` when a password is kept in the game (Settings, hidden spot right of the panel).

- `POST /<page>.php` → `https://www.boomlings.com/database/<page>.php`
- `GET /audio-proxy?url=` → song files (Newgrounds / GD file hosts only)

Every request needs `X-WD-Key`; its SHA-256 must equal the `WD_KEY_HASH` environment variable of the Vercel project.
Builds are skipped for commits that do not touch this folder (`ignoreCommand` in `vercel.json`).
