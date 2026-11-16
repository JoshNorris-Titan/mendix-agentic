# {{NAME}}: environment register

One row per constant, scheduled event and HTTP header, with the value each Mendix Cloud environment
should have. The environments themselves are described in `environments.md`.

- **Change the register first, then the Portal.** A release's Portal steps come from this file's
  changes since the last deploy.
- **Every new constant or scheduled event gets a row in the same change.** The Gate 4 reviewer
  flags one without a row.
- The release runbook and starter step 9 (environments) compare this file with the Portal through the
  read-only Deploy API (`cloud-read.mjs check-register`).

Keep the table shapes: the checker reads them. Environment columns use the Portal's environment
names exactly.

## Constants

Cell values: `default` (the model default, no Portal override), `set` (a secret: must be set and
masked in the Portal; never write the value here), `blank`, or the literal value.

| Constant | Type | Secret | Model default | {{ENV_COLUMNS}} | Notes |
|---|---|---|---|{{ENV_COLUMN_RULE}}---|
{{CONSTANT_ROWS}}

## Scheduled events

Cell values: `on` or `off`. "Runs" is the real local time in the business time zone, with the
daylight-saving note where it matters. A renamed event starts disabled on Cloud.

| Scheduled event | Flow | Runs | {{ENV_COLUMNS}} | Notes |
|---|---|---|{{ENV_COLUMN_RULE}}---|
{{EVENT_ROWS}}

## HTTP headers

Set per environment in the Portal (Environment Details → Network → HTTP Headers). Cell values: `yes`
or `no`.

| Header | Value | {{ENV_COLUMNS}} | Notes |
|---|---|{{ENV_COLUMN_RULE}}---|
{{HEADER_ROWS}}
