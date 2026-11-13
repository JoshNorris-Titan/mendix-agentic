# Parked tickets

On 2026-11-13 Josh cleared the board for a clean slate now that the suite is in real use. Every
open ticket (71: backlog, ready, in progress and in review) was moved here unchanged. The tracker
reads only `planning/tickets/`, so nothing here shows on the board or blocks anything, and ids are
never reused (the issued-id mark stays at 264).

To bring one back when it's needed again, move its file up a folder and run
`node .claude/skills/ticket/ticket.js index`. Before filing something new, check here first — it
may already be written up.
