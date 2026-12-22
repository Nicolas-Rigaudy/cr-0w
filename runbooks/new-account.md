# Set up a new cdx account for crow

A fresh cdx profile is bare: no crow env, no hooks, no memory links, no crow skills. `crow doctor` (profiles check)
lists what a `use` account with permanent memory still misses.

1. Log in with cdx, then add the account to `local/accounts.yaml` (policy, memory mode).
2. `bin/crow-memory link <account>`: links every `local/memory/<slug>` into the profile. Empty real dirs are fine.
3. Settings: back up `<profile>/claude-home/.claude/settings.json`, then copy from the default account's settings:
   `env` (CROW_HOME, CLAUDE_CODE_AUTO_COMPACT_WINDOW, BROWSER, gh/glab config dirs), `hooks` (cdx notify,
   `crow-ctx idle-hook`, the RTK PreToolUse hook, `<hub>/bin/crow-prompt hook` as PermissionRequest so
   Nest shows the prompt), `attribution: {commit: "", pr: ""}`, `effortLevel`, `tui`.
   Then `bin/crow-ctx cap apply` sets the context caps (`runbooks/long-sessions.md`).
   Skip account-specific blocks such as `autoMode`. `jq -s` merges them in one step.
   Then `bin/crow-agent-guard install <account>` adds the PreToolUse guard: a push, merge, mail or Teams send
   asked for by an agent message (`cdx send --from`) asks the owner (item_333).
   `bin/crow-roadmap install <account>` adds the PostToolUse hook that keeps roadmap docs current
   (runbooks/roadmap-upkeep.md).
4. Skills: `crow modules link <account>` links the skills of on bricks (crow.yaml) into `<profile>/claude-home/.claude/skills/` and drops links to off ones (plain copies are left alone: delete them first). Step 2 does this too. Design skills are not linked: `bin/crow-skills-ext link` installs the crow-design plugin, disabled, and the hub project gets `"disabledMcpServers": ["playwright"]` in the profile `.claude.json`.
5. Status line (optional): copy `plugins/claude-hud/` and `plugins/cache/claude-hud/` from the default profile and
   point `statusLine.command` at the new profile path.
6. MCP connectors are per account: run `/mcp` in a session on the new account and authenticate what it needs.
7. `crow doctor` shows `profiles ok`.

## Quota reading stuck

`crow doctor --credentials` and the daily watch report `quota reading stuck` when a usable account's reading is stale
and `cdx status --fresh` does not renew it. The login can still be valid. On a Claude account cdx reads the quota with
a short-lived access token, and only a real Claude Code call renews that token. Start a session on the account with a
first message (the finding gives the command), then check with `cdx status`. If the reading stays stuck, log in again
with `cdx login <account>`.
