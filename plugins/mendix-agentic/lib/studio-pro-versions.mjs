// What the suite knows about each Studio Pro version it was proven on: the one place such facts are kept (SPB-254).
// Every script and hook that behaves differently by version asks here; test/studio-pro-versions.test.mjs fails when live
// code compares a version number anywhere else. The PowerShell scripts take their answers from the Node ones
// (launch.mjs's settings, config.mjs's cfg).
//
// Adding a version: prove it, add its row, name the evidence. A fact not proven stays null ("unknown").
// A version with no row is unknown throughout: factsFor is null, fact() is null, and unknown takes the careful route at
// every caller. There is no "this version and later" and no borrowing from a neighbour, since a patch release can change
// all of this (11.12.2 to 11.12.6 differ in saving, access rules and ranges, and 11.13.0 is behind 11.12.6 in all three). Which kind of connection such a version has
// is read from its own tool list (studio-pro-authoring/scripts/lib/mcp.mjs kind() and checkForm()).
//
//   connection     "documents": ped_* tools; "script": one lisp_run_script tool
//   errorCheck     what the check takes: "documents" (a list of exact documents), "filters" (name prefixes), "script"
//   savesWrites    a write over the connection reaches the disk by itself, within seconds: true; false: only once Studio Pro saves
//   sideBySide     two Studio Pros of this version run at once, each on its own port
//   accessRules    "full": every change over the connection; "script": every one but taking a role off, as a script;
//                  "retire": 11.12.2's subset, the rest by retiring the rule (access-rules-core.mjs)
//   returnType     a new microflow's return type: "object" ({ type, entity }) or "string"; null where it's a script
//   position       a new microflow object's place: "relativeMiddlePoint" or "xy"; null where it's a script
//   retrieveRange  the connection can set a retrieve's range
//   directCommit   commit and push by calling Studio Pro (vc_commit, vc_push); else its window (sp-commit.ps1)
//   moduleUpdate   Studio Pro's Marketplace update that keeps a project's changes, driven by marketplace-update
//   handsOff       a run with no person, from the plan to a pushed ticket branch
export const VERSIONS = {
  "11.12.2": {
    connection: "documents", errorCheck: "documents", savesWrites: false, sideBySide: true, accessRules: "retire",
    returnType: "object", position: "relativeMiddlePoint", retrieveRange: false,
    directCommit: false, moduleUpdate: false, handsOff: true,
    evidence: "SPB-015 and SPB-032 (access rules), SPB-055 (saving, return type), SPB-134 (positions, ranges); SPB-261 (side by side: planning/reviews/version-runs/11.12.2.md); hands-off on a copy of Titan Time and on the test app (11.12.2-hands-off.md)",
  },
  "11.12.3": {
    connection: "documents", errorCheck: "documents", savesWrites: false, sideBySide: true, accessRules: "retire",
    returnType: "object", position: "relativeMiddlePoint", retrieveRange: false,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-257 (planning/reviews/version-runs/11.12.3.md and 11.12.3-screen.md); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.12.3-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.12.4": {
    connection: "documents", errorCheck: "documents", savesWrites: false, sideBySide: true, accessRules: "full",
    returnType: "object", position: "relativeMiddlePoint", retrieveRange: true,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-257 (planning/reviews/version-runs/11.12.4.md and 11.12.4-screen.md); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.12.4-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.12.5": {
    connection: "documents", errorCheck: "documents", savesWrites: true, sideBySide: true, accessRules: "full",
    returnType: "object", position: "relativeMiddlePoint", retrieveRange: true,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-257 (planning/reviews/version-runs/11.12.5.md and 11.12.5-screen.md); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.12.5-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.12.6": {
    connection: "documents", errorCheck: "documents", savesWrites: true, sideBySide: true, accessRules: "full",
    returnType: "object", position: "relativeMiddlePoint", retrieveRange: true,
    directCommit: false, moduleUpdate: false, handsOff: true,
    evidence: "SPB-015 (access rules), SPB-055 (saving, return type), SPB-056 (positions), SPB-093 (side by side); hands-off from the studio-pro-box research and on the test app (planning/reviews/version-runs/11.12.6-hands-off.md)",
  },
  "11.12.7": {
    connection: "documents", errorCheck: "documents", savesWrites: true, sideBySide: true, accessRules: "full",
    returnType: "object", position: "relativeMiddlePoint", retrieveRange: true,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-257 (planning/reviews/version-runs/11.12.7.md and 11.12.7-screen.md); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.12.7-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.12.8": {
    connection: "documents", errorCheck: "documents", savesWrites: true, sideBySide: true, accessRules: "full",
    returnType: "object", position: "relativeMiddlePoint", retrieveRange: true,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-257 (planning/reviews/version-runs/11.12.8.md and 11.12.8-screen.md); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.12.8-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.12.9": {
    connection: "documents", errorCheck: "documents", savesWrites: true, sideBySide: true, accessRules: "full",
    returnType: "object", position: "relativeMiddlePoint", retrieveRange: true,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-257 (planning/reviews/version-runs/11.12.9.md and 11.12.9-screen.md); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.12.9-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.13.0": {
    connection: "documents", errorCheck: "documents", savesWrites: false, sideBySide: true, accessRules: "retire",
    returnType: "string", position: "xy", retrieveRange: false,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-260 (planning/reviews/version-runs/11.13.0.md and 11.13.0-recheck.md); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.13.0-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.14.0": {
    connection: "documents", errorCheck: "documents", savesWrites: false, sideBySide: true, accessRules: "full",
    returnType: "string", position: "xy", retrieveRange: true,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-260 (planning/reviews/version-runs/11.14.0.md and 11.14.0-screen.md); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.14.0-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.15.0": {
    connection: "documents", errorCheck: "filters", savesWrites: true, sideBySide: true, accessRules: "full",
    returnType: "string", position: "xy", retrieveRange: true,
    directCommit: false, moduleUpdate: false, handsOff: true,
    evidence: "SPB-015 (access rules), SPB-055 (saving, return type), SPB-069 (the direct commit: two tries on one day, each past the connection's 30 s limit behind a Sign In box nobody had answered; it landed once the box was cancelled; on 2026-12-25 the suite's own direct commit and push worked on the test app with its 4 Sign In boxes declined, but stay off until it's known whether a commit that way goes through over errors, which the suite's route through the Commit window stops (SPB-300; not known on 11.17.0 to 11.18.0 either)), SPB-093 (side by side); hands-off on the test app (SPB-261, planning/reviews/version-runs/11.15.0-hands-off.md)",
  },
  "11.16.0": {
    connection: "documents", errorCheck: "filters", savesWrites: true, sideBySide: true, accessRules: "full",
    returnType: "string", position: "xy", retrieveRange: true,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-259 (planning/reviews/version-runs/11.16.0.md); the suite's own direct commit and push worked here on the test app, its 4 Sign In boxes declined (2026-12-25), but stay off until it's known whether a commit that way goes through over errors, which the suite's route through the Commit window stops (SPB-300; not known on 11.17.0 to 11.18.0 either); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.16.0-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.16.1": {
    connection: "documents", errorCheck: "filters", savesWrites: true, sideBySide: true, accessRules: "full",
    returnType: "string", position: "xy", retrieveRange: true,
    directCommit: false, moduleUpdate: null, handsOff: true,
    evidence: "SPB-259 (planning/reviews/version-runs/11.16.1.md and 11.16.1-screen.md); the suite's own direct commit and push worked here on the test app, its 4 Sign In boxes declined (2026-12-25), but stay off until it's known whether a commit that way goes through over errors, which the suite's route through the Commit window stops (SPB-300; not known on 11.17.0 to 11.18.0 either); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.16.1-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
  "11.17.0": {
    connection: "script", errorCheck: "script", savesWrites: true, sideBySide: true, accessRules: "script",
    returnType: null, position: null, retrieveRange: true,
    directCommit: true, moduleUpdate: true, handsOff: true,
    evidence: "SPB-049 (side by side), SPB-066 (saving, scripts), SPB-069 and SPB-153 (commit and push), SPB-071 (access rules), SPB-076 (hands-off; on the test app too: planning/reviews/version-runs/11.17.0-hands-off.md), SPB-191 (module update)",
  },
  "11.17.1": {
    connection: "script", errorCheck: "script", savesWrites: true, sideBySide: true, accessRules: "script",
    returnType: null, position: null, retrieveRange: true,
    directCommit: true, moduleUpdate: null, handsOff: true,
    evidence: "SPB-262 (planning/reviews/version-runs/11.17.1.md: every part, the suite's own commit and push through the connection included); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.17.1-hands-off.md; not tried yet: the Marketplace update",
  },
  "11.18.0": {
    connection: "script", errorCheck: "script", savesWrites: true, sideBySide: true, accessRules: "script",
    returnType: null, position: null, retrieveRange: true,
    directCommit: true, moduleUpdate: null, handsOff: true,
    evidence: "SPB-258 (planning/reviews/version-runs/11.18.0.md and 11.18.0-screen.md; its commit and push went through the connection); side by side (either app closed with the other still answering, a third on a taken port refused); hands-off: 11.18.0-hands-off.md (SPB-261); not tried yet: the Marketplace update",
  },
};

// Versions whose rule for the connection's extra jobs (execute_handler) stays as it was proven: only a Marketplace install
// counts as a change to the app. Everywhere else lib/handlers.mjs's list decides (SPB-258).
export const LOOSE_HANDLERS = new Set(["11.15.0", "11.17.0"]);

// What an app should know before it moves to a version (upgrade.mjs ready says it). Kept apart from the rows, since a
// version can have a warning before it is proven. Client certificates: Mendix's release notes list them as broken in 11.12.5
// and 11.15.0 only, mended in 11.12.6 and 11.16.0 (read 2026-12-27). 11.17 and 11.18 were listed too until Mendix took that
// back on 2026-12-23: "the faulty change was already reverted in 11.16.0, so these versions are not affected"
// (github.com/mendix/docs/commit/04f2deaa43f0a9092716c53dced3658ce3396d08; SPB-310).
const certificates = (mended) => `REST, OData, web services and everything else that signs in with a client certificate fail, because the certificate isn't sent: if the app uses one, move to ${mended} or later instead, where Mendix mended it (release notes)`;
const WARNINGS = {
  "11.12.5": [certificates("11.12.6")],
  "11.15.0": [certificates("11.16.0")],
  "11.18.0": [
    "every Send email activity that uses STARTTLS or SSL/TLS gets Check server identity switched on, even where it was off: a mail server with a self-signed or private certificate then refuses, until its authority is in the CACertificates runtime setting or the option is switched off again (11.18 release notes)"],
};
export const warningsFor = (version) => { const r = release(version); return r && Object.hasOwn(WARNINGS, r) ? WARNINGS[r] : []; };

// How long an app's paths may be on a version, on Windows: Mendix's 11.18.0 release notes. From there Studio Pro warns when
// it opens a versioned app from a longer folder. The .mpr limit is what it allows a new app: the copies it keeps in
// .mendix-cache have longer paths, and with one over the limit an app couldn't be opened or merged (SPB-310).
export function pathLimits(version) {
  const [major, minor] = (release(version) ?? "0.0.0").split(".").map(Number);
  return major > 11 || (major === 11 && minor >= 18) ? { folder: 177, mpr: 210 } : { folder: 259, mpr: Infinity };
}

// "11.12.6", "11.12.6.12345" and "11.12.6+sha" are 11.12.6; "11.12", "Mendix 11.12.6" and nothing are no version
export function release(version) {
  const m = String(version ?? "").trim().match(/^(\d+\.\d+\.\d+)(?=$|[.+])/);
  return m ? m[1] : null;
}
export const factsFor = (version) => { const r = release(version); return r && Object.hasOwn(VERSIONS, r) ? VERSIONS[r] : null; };
// One fact, or null when it isn't known. A misspelt fact is a bug, not an unknown.
export function fact(version, name) {
  if (!Object.hasOwn(VERSIONS["11.17.0"], name)) throw new Error(`no such Studio Pro fact: ${name}`);
  return factsFor(version)?.[name] ?? null;
}
export const versionsWith = (name, value = true) => Object.keys(VERSIONS).filter((v) => fact(v, name) === value);
// "11.12.6, 11.15.0 and 11.17.0", for messages
export const listed = (versions) => versions.length < 2 ? versions.join("") : `${versions.slice(0, -1).join(", ")} and ${versions.at(-1)}`;

// Session start's line for a project on a version with no row; null when it has one, or no version is set.
export function unprovenNote(version) {
  if (!version || factsFor(version)) return null;
  return `Studio Pro ${version} isn't one the suite has been proven on (${listed(Object.keys(VERSIONS))} are), so it takes the careful route there: save after each change, commit through Studio Pro's window (vc.mjs), access rule changes and Marketplace module updates are Josh's own steps in Studio Pro, no hands-off run. Tell Josh once, in one line.`;
}
