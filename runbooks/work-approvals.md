# Work approvals from Nest (`crow approve`)

A work push, MR, mail or Teams post needs the owner's OK on the exact text. `crow approve` files
the text in the core inbox, waits, and goes on only after Approve. Merge has no approval.

## Commands
```bash
# Push the current branch. The owner reads the branch, commits, remote and head.
crow approve push [--repo DIR] [--remote origin] [--branch B] [--force-with-lease]

# Run a command with the approved text: @text is replaced by the content of the file.
crow approve run --action mr --target "group/app: topic to main" --text-file mr.md -- \
  glab mr create --source-branch topic --title "..." --description @text

# Only ask. Prints the answer as JSON; exit 0 means approved. The session then acts itself.
crow approve request --action mail --target "a@example.com" --text-file draft.txt

crow approve list            # what waits
crow approve show ID         # the text
crow approve answer ID       # the owner answers in a terminal
```
- Default wait: 30 minutes (`--timeout SECONDS`). A stopped or expired wait withdraws the row.
- Run it in the background from a session: a Bash call stops earlier than the wait.
- Any non-zero exit means nothing was approved. A reject prints its note.

## What is checked
- The answer names the SHA-256 of the action, target, text, commits, command and folder.
- The text is read again from the file or the repository at the answer and just before the action.
  A change gives 409 in Nest, shows the new text there, and nothing runs.
- `push` sends the exact commit shown, so a later local commit stays local.
- Nest opens Approve once the end of the text was on screen. There is no bulk approve.
- The first answer wins, from Nest or from the terminal.
- Each answer is one line of `local/state/actions.jsonl`: `action` (`approval-approve` or
  `approval-reject`), `actor`, `surface`, `target`, `text_hash`, and the note in `message`.

## Limits
- `request` covers the text only. For mail and Teams the session sends the text itself: send the
  file unchanged.
- `crow approve answer` refuses to run without a terminal, and the risky list
  (`share/risky-actions.json`) keeps background runs from `answer`, `push` and `run`.
- `crow-hub-guard` lets one plain `crow approve push|run|request` through. A chained command is
  asked about as before.
