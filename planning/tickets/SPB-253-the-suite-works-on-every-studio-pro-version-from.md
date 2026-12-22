---
id: SPB-253
title: The suite works on every Studio Pro version from 11.12.2 to the newest
type: epic
status: backlog
priority: P2
epic: 
estimate: 
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-253 — The suite works on every Studio Pro version from 11.12.2 to the newest

## Context

Josh asked for this on 2026-12-22. **Planned only: don't start until he says so.**

On that day the range held **16 releases**, from Mendix's release notes:

| Release | Dates (2026) | Suite today |
|---|---|---|
| 11.12.2 | Jul 27 | Proven, with known limits |
| 11.12.3, .4, .5 | Aug 14, Aug 31, Sep 28 | Never tried |
| 11.12.6 | Oct 8 | Proven |
| 11.12.7, .8, .9 | Nov 9, Nov 18, Nov 30 | Never tried |
| 11.13.0, 11.14.0 | Jul 28, Aug 26 | Never tried |
| 11.15.0 | Sep 30 | Proven with a person; hands-off runs refused |
| 11.16.0, 11.16.1 | Oct 28, Nov 3 | Never tried |
| 11.17.0 | Nov 24 | Proven |
| 11.17.1 | Dec 9 | Never tried |
| 11.18.0 (long-term support) | Dec 18 | Never tried |

"Works" means: every job the suite does has a route on that version that was run there and passed, or a named limit in
`tested-limits.md` saying what a person does instead. It does not mean every version can do the same things: 11.12.2's
connection can't set a retrieve's range, for example, and no suite change fixes that.

### What is wrong today (read from the code at 2.42.0)

1. **Version facts are scattered and disagree.** Eleven decisions in ten files go by version (list in `planning/reviews/spb-253-prep/findings.md`), among them: `connectionKind`,
   `writesSaveThemselves`, `errorCheckShape` (`hooks/lib.mjs`), `SIDE_BY_SIDE_VERSIONS` (`launch.mjs`), `versionCaps`
   (`access-rules-core.mjs`), `MIN_VERSION` (`vc-connection.mjs`), `PROVEN_VERSIONS` (`autonomous/scripts/config.mjs`),
   `SAVES_ON_EDIT` (`checkout.mjs`), and the checks in `mf-build.mjs` and `style-reach.mjs`.
2. **An untested version is sometimes assumed to work.** Direct commit and push is open to "11.17 and later", so 11.18
   gets it unproven. `SAVES_ON_EDIT` treats everything from 11.12.6 up as saving itself, while `writesSaveThemselves`
   answers "unknown" for 11.12.7.
3. **An untested version is elsewhere cut back hard.** On 11.17.1, every access-rule change becomes a step for Josh and
   side-by-side Studio Pros are refused, though 11.17.0 does both.
4. **Proof is by hand.** The `probe-*` and `prove-*` scripts each cover one topic; nothing runs them all for one version.

## Plan

One table of facts, one command that proves a version, then the versions in groups. Each group is its own release.

1. **SPB-254** One table of version facts that all the code reads. No behaviour change on the four proven versions.
2. **SPB-255** Install the 12 missing versions and make a test app for each. Can run beside step 1.
3. **SPB-256** One command that proves a version, checked first against the four versions we already know.
4. **SPB-257** 11.12.3, .4, .5, .7, .8, .9.
5. **SPB-258** 11.18.0, ahead of the older monthlies because it is the long-term release projects will move to.
6. **SPB-259** 11.16.0, 11.16.1 and 11.17.1.
7. **SPB-260** 11.13.0 and 11.14.0, last because a project has little reason to stay on them.
8. **SPB-261** Close the gaps on versions already called proven: hands-off on 11.15.0, side by side on 11.12.2.
9. **SPB-262** Keep up with new releases, so "the newest version" stays true.

## Acceptance criteria

- [ ] SPB-254 to SPB-262 are done, or cancelled with a reason.
- [ ] Every release from 11.12.2 to the newest one out when this closes has a row in the version table, with evidence from a run on that version.
- [ ] Every limit found is in `tested-limits.md` with what to do instead.
- [ ] The README says which versions are supported, generated from or tested against the table.

## Notes

- **Not in here:** moving a project to a newer version (SPB-192), and new features that a version offers but the suite doesn't use yet.
- **Order against other work.** SPB-254 waits for SPB-191, which is changing the suite now. SPB-192's readiness report asks
  whether the suite is proven on the target version, which this table answers. SPB-247 (roles) touches about 120 files,
  so don't run it side by side with SPB-254. Josh picks which goes first.
- **Where:** studio-box-2 has 11.12.2, 11.12.6, 11.15.0 and 11.17.0, 16 GB of memory and 135 GB free. All 12 missing installers
  answer at `https://artifacts.rnd.mendix.com/modelers/Mendix-<version>-Setup.exe`, about 0.7 GB each. studio-box-1 refused the sign-in from here.
- **Release-note items to watch** are in the ticket for each version. They come from a summary of Mendix's notes: check the page before relying on one.
- Sources: https://docs.mendix.com/releasenotes/studio-pro/11/ and https://docs.mendix.com/releasenotes/studio-pro/lts-mts/
- **Prep done 2026-12-22, read-only** (`planning/reviews/spb-253-prep/findings.md`): the versions compared from their own files, and the suite's answer for each of the 16. Nothing in it is proof; SPB-256 is.
