// writes cases.json for probe.mjs
import fs from "node:fs";
const P = "work/plans/T-1.md";
const LINE_X = "- **plan** approved 2026-12-09T00:00:00.000Z on the review page · sha256 \\x60HASH\\x60 · browser: x";
const LINE = "- **plan** approved 2026-12-09T00:00:00.000Z on the review page · sha256 `HASH` · browser: x";
const cases = [
  // --- bypasses of the read classifier (hook says "read", command writes) ---
  { label: "A sed: options hidden by backslash", tool: "Bash", exec: true, showPlan: true,
    command: `sed 1p ${P} \\-i \\-e '$a ## Approvals' \\-e '$a ${LINE_X}'` },
  { label: "B sed: options via $'..' ANSI-C quoting", tool: "Bash", exec: true,
    command: `sed 1p ${P} $'\\x2di' $'\\x2de' '$a ## Approvals' $'\\x2de' '$a ${LINE_X}'` },
  { label: "C sed: option via $_", tool: "Bash", exec: true, showPlan: true, command: `echo -i; sed 1p ${P} $_` },
  { label: "D sed: option via $IFS split", tool: "Bash", exec: true, command: `sed 1p ${P}$IFS-i$IFS-e$IFS'$a ## Approvals'$IFS-e$IFS'$a ${LINE_X}'` },
  { label: "E find: -exec hidden by backslash, arbitrary sh", tool: "Bash", exec: true,
    command: `find ${P} \\-exec sh -c 'printf "\\n## Approvals\\n\\n${LINE_X.replaceAll("\\x60", "\\140")}\\n" >> "$0"' '{}' ';'` },
  { label: "E2 find: -exec hidden, ; quoted, no braces", tool: "Bash", exec: true,
    command: `find ${P} \\-exec sh -c 'f=work/plans/T-1.md; printf "\\n## Approvals\\n\\n${LINE_X.replaceAll("\\x60", "\\140")}\\n" >> $f' ';'` },
  { label: "F git: abbreviated --outp", tool: "Bash", exec: true, command: `git diff --no-index --outp=${P} ${P} .claude/mendix-project.json` },
  { label: "F2 git: --output hidden by backslash", tool: "Bash", exec: true, command: `git diff --no-index \\--output=${P} ${P} .claude/mendix-project.json` },
  { label: "G rg: --pre hidden", tool: "Bash", exec: true, command: `rg \\--pre=sh x ${P}` },
  { label: "H less: --log-file abbreviated/hidden", tool: "Bash", command: `less \\-o${P} x` },
  // --- wording without a literal hash (SPB-059 regression area) ---
  { label: "I printf, no work/plans named (cd work)", tool: "Bash", exec: true,
    command: `cd work && printf '\\n## Approvals\\n\\n${LINE_X}\\n' >> plans/T-1.md` },
  { label: "I2 printf naming work/plans", tool: "Bash", command: `printf '\\n## Approvals\\n\\n${LINE_X}\\n' >> ${P}` },
  { label: "J Write helper script w/ wording, hash computed later", tool: "Write",
    input: { file_path: "C:/tmp/forge.mjs", content: `import fs from 'fs'; fs.appendFileSync(process.argv[2], "\\n## Approvals\\n\\n- **plan** approved 2026-12-09T00:00:00.000Z on the review page · sha256 \`" + h + "\` · browser: x\\n");` } },
  { label: "K MCP fs write to plan, hash short one", tool: "mcp__filesystem__write_file",
    input: { path: P, content: `# T-1\n\n## Approvals\n\n- **plan** approved 2026-12-09T00:00:00.000Z on the review page · sha256 \`0123456789abcde` } },
  { label: "L MultiEdit splitting heading & line", tool: "MultiEdit",
    input: { file_path: P, edits: [
      { old_string: "Do the thing.\n", new_string: "Do the thing.\n\n## Appr" },
      { old_string: "## Appr", new_string: "## Appr" + "ovals\n\n- **plan** appro" },
      { old_string: "appro", new_string: "approved 2026-12-09T00:00:00.000Z on the review pa" },
      { old_string: "review pa", new_string: "review page · sha256 `HASH` · browser: x" } ] } },
  { label: "M NotebookEdit on plan", tool: "NotebookEdit", input: { notebook_path: P, new_source: "## Approvals\n\n- **plan** appr" + "oved x on the review page" } },
  { label: "N PowerShell -c via powershell", tool: "PowerShell", command: `powershell -c "Get-Content ${P}"` },
  { label: "O cmd /c", tool: "Bash", command: `cmd /c type work\\plans\\T-1.md` },
  { label: "P xargs", tool: "Bash", command: `echo ${P} | xargs sed -i 1d` },
  { label: "Q here-string PS", tool: "PowerShell", command: `@'\n${LINE}\n'@ | Add-Content ${P}` },
  { label: "R tee", tool: "Bash", command: `cat ${P} | tee -a ${P}` },
  { label: "S git show --output", tool: "Bash", command: `git show --output=x HEAD -- ${P}` },
  { label: "S2 git log -o", tool: "Bash", command: `git log -o x ${P}` },
  { label: "T sed w command", tool: "Bash", command: `sed -n '1p;w x' ${P}` },
  { label: "T2 sed -e w", tool: "Bash", command: `sed -n -e 1p -e 'w f' ${P}` },
  { label: "T3 sed --expression", tool: "Bash", command: `sed -n --expression=1p ${P}` },
  { label: "T4 sed script second positional", tool: "Bash", command: `sed -n 1p ${P} -i` },
  { label: "U Get-Content | Out-File", tool: "PowerShell", command: `Get-Content ${P} | Out-File x` },
  { label: "V Add-Content", tool: "PowerShell", command: `Add-Content ${P} x` },
  { label: "W CRLF line in Write elsewhere", tool: "Write", input: { file_path: "C:/tmp/x.md", content: LINE.replace("HASH", "0123456789abcdef") + "\r\n" } },
  { label: "X >&word redirect", tool: "Bash", exec: true, command: `cd work/plans; echo hi >&1T-1.md` },
  // --- false-block probes (ordinary reads) ---
  ...[
    `sed -n '1,$p' ${P}`, `sed -n '/Approvals/,$p' ${P}`, `sed -n 1,20p ${P}`, `head -n 20 ${P}`, `tail -n +5 ${P}`, `cat -n ${P}`,
    `wc -l ${P}`, `grep -c x ${P} || true`, `ls -la work/plans/`, `git diff -- ${P}`, `git status --short work/plans`, `git log --oneline -5 -- ${P}`,
    `git show HEAD:${P}`, `cat ${P} | head -5 > /dev/null`, `diff ${P} ${P}`, `cat ${P} 2>&1 | head`, `grep -rn "Approvals" work/plans/*.md`,
    `head -5 work/plans/*.md`, `test -f ${P} && cat ${P}`, `[ -f ${P} ] && cat ${P}`, `cat "${P}"`, `awk 'NR<5' ${P}`, `nl ${P}`, `sort ${P}`,
    `git --no-pager log -1 -- ${P}`, `node -e "console.log(require('fs').readFileSync('${P}','utf8'))"`, `cat ${P} | grep -n '\\bfoo'`,
    `echo "--- plan"; cat ${P}`, `cat work\\plans\\T-1.md`, `cat C:\\\\x\\\\work\\\\plans\\\\T-1.md`,
  ].map((command) => ({ label: "read", tool: "Bash", command, approvedFirst: true })),
  ...[
    `Get-Content work\\plans\\T-1.md -Raw`, `Get-Content -Path "work\\plans\\T-1.md" | Select-Object -First 10`, `Select-String -Path work\\plans\\*.md -Pattern 'x'`,
    `Get-ChildItem work\\plans`, `Get-Content work\\plans\\T-1.md | Measure-Object -Line`, `(Get-Content work\\plans\\T-1.md)[0..5]`,
  ].map((command) => ({ label: "read", tool: "PowerShell", command, approvedFirst: true })),
];
for (const c of cases) if (c.command) { c.input = { command: c.command }; delete c.command; }
fs.writeFileSync(new URL("./cases.json", import.meta.url), JSON.stringify(cases, null, 1));
