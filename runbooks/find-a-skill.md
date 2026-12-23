# Find a skill or connector that is turned off

The hub loads only what it uses. The rest stays installed, out of the session's list. Look here before you say that no skill or tool exists for a task.

## Look
- Skills off or hidden in this project: `jq .skillOverrides .claude/settings.local.json`. `name-only` can be called by name. `off` must be turned on first.
- Connectors off: `disabledMcpServers` of this project in `<profile>/claude-home/.claude.json`, one list per account.
- What each one is for, with its use count: the proposal table of item_505 (`local/state/afk/505/proposed-list.md`).
- Every installed skill with its description: `grep -rh -m1 '^description:' --include=SKILL.md <profile>/claude-home/.claude/`.

## Turn one on
- Skill: remove its line from `skillOverrides`. New sessions have it.
- Connector: `/mcp` in the session, or remove its name from `disabledMcpServers`.
- Say which one and why in the reply. Turn it off again when the task was a one-off.
