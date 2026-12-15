## item_332_nest_chat_and_asks_update_as_fast_as_the_terminal - Nest chat and asks update as fast as the terminal
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 80%
> Progress: 30%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Chat messages and ask questions reach Nest seconds after the terminal, and an answered ask can show again. Push updates instead of polling, and hide an answered ask at once.
- Keywords: nest, chat, ask dock, poll, latency, sse, stream, lag
- Use when: Nest chat or ask lag, an ask shown twice.
- Skip when: the Projects pages (req_075).

# Problem
- Owner 2026-12-01: asks from Nest are slow and sometimes laggy, they seem to ask again, and normal messages are slower than the terminal.
- Findings:
  - The chat polls every 3 s (`tools/nest/src/data/useConversation.ts:8` CHAT_POLL). The terminal view polls every 1 s (`ui/Terminal.tsx:11`).
  - The ask comes from `agent.prompt` in the work data, which polls every 5 s (`data/api.ts:261`). A new question can take up to 5 s to show.
  - After an answer, `sendAsk` (`screens/Chat.tsx:178`) calls `refresh()` once. If core has not cleared the prompt yet, the same ask comes back and the dock shows it again until the next 5 s poll. That is the "asks again" effect.

# Scope
- In:
  - The dock hides an answered prompt id locally until the data shows another prompt or none (quick fix, unit tested).
  - While a session is live or a prompt is open, chat and work data refresh fast (1 s or less) and slow down when idle, as `useButler` already does.
  - Use the core SSE section stream (item_146) for `work` and the conversation tail when it carries them, with polling as the fallback.
  - Measure before and after: the time from a terminal line to Nest, and from an ask to the dock, on the phone over the tailnet.
- Out:
  - Chat layout changes.

# Acceptance criteria
- AC1: An answered ask never shows again (test with a stale refresh fixture).
- AC2: A new ask shows in Nest within 1.5 s of the terminal; a chat line within 1.5 s (measured, numbers in Notes).
- AC3: An idle Nest does not poll faster than today (check in the network panel).
- AC4: tsc, vitest and audit:scroll pass; live on the tailnet.

# AC Traceability
- AC1 -> done 2026-12-01: `src/data/answered.ts` keeps answered prompt ids per pid, Chat and Desk read prompts through `promptOf`; `answered.test.ts` covers a stale refresh, the next prompt and a cleared prompt.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (owner side note 2026-12-01, no request)
- Primary task(s): (none yet)

# Dependencies
- item_146 SSE section stream (reuse it when it covers work and conversations).

# Priority
- Priority: High
- Rationale: The owner answers sessions from Nest every day. AC1 is a small fix and can go first.

# Notes
- 2026-12-01 AC1 built: one store for the page, so an answer given on Desk also hides it in Chat. A refused answer stays shown.
- 2026-12-01 measured: the prompt lives in the `dispatch` section (`crow-runs json`, 1.9 to 2.2 s per run, core TTL 20 s in serve_cmd.go, 10 s in DefaultTTL). Core reads are stale-while-revalidate and Nest polls every 5 s, so a new ask can take 10 to 25 s. AC2 (1.5 s) needs a cheap prompt-only source (crow-prompt per live session, or a file watch) pushed over item_146 SSE; faster polling of `crow-runs json` cannot reach it.
- Chat.tsx is not touched by the parallel MR session (Desk.tsx and deskPanes.ts are).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T23:51:19.528777+00:00 | cdx | 122a0c2cdbde490ca8382b74984b5ffc | item-332-chat-fast | running |  |  |

