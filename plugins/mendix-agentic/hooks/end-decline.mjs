// PermissionRequest and PermissionDenied on the Studio Pro connection's execute_handler: ends the helper guard-handlers.mjs started to
// cancel a Sign In box during Claude's own vc_commit or vc_push (SPB-306). Claude Code asks for permission after that hook, and no
// hook tells when the call then starts: while a prompt waits, or after a denial, a Sign In box in Studio Pro is a person's own.
// A call allowed in a prompt goes on without the helper: a box it brings up holds it until somebody answers. Decides nothing.
import { readEvent, projectDir } from "./lib.mjs";
import { endDecline } from "../lib/decline-sign-in.mjs";
import { noteFile, stepOf } from "../lib/direct-vc.mjs";

const event = readEvent(), name = String(event?.tool_input?.name || "").trim().toLowerCase();
if (event && stepOf(name)) try { endDecline(`${noteFile(projectDir(event), name)}.decline`); } catch { /* it ends by its time */ }
process.exit(0);
