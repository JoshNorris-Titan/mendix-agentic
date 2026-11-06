# SPB-118 proof on SPB Starter (C:\Users\Josh\Mendix\spb-starter, Studio Pro 11.12.6, MCP 7797), 2026-11-05
1. ped_update_document on Core.UT_SUB_Migration_HasRun_TrueAfterMarkApplied: the MarkApplied call replaced by a
   Create object Core.AppliedMigration (MigrationName 'ut-migration-applied', AppliedOn [%CurrentDateTime%], commit Yes);
   HasRun called with 'ut-migration-applied'; messages and documentation updated; renamed to
   UT_SUB_Migration_HasRun_TrueForAppliedRow. ped_check_errors (documents shape): No errors found.
2. App started with planning\tools\run-app.ps1 -App starter -Action start; run-unit-tests.mjs --expect <new test>: 1-baseline.txt (17/17 pass).
3. Core.SUB_Migration_HasRun end event returnValue set to '$Found = empty' (inverted); app stopped and started;
   run-unit-tests.mjs --expect-red <new test>: 2-broken-shown-red.txt -> SHOWN RED (the old test was NOT RED in SPB-103's p2-2-broken.txt).
4. HasRun put back to '$Found != empty' (read back, check clean); app restarted; 3-restored.txt (17/17 pass). App stopped.
5. git -C spb-starter\main status afterwards:
 M "SPB Starter.mpr"
 M mprcontents/89/25/89259d71-a535-400e-ae17-268144640020.mxunit
   (89259d71... is the test's unit; HasRun's unit 01bedcc8... is unchanged.) Left uncommitted in spb-starter.
