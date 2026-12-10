// round 2: writes against an approved plan (touchesApprovals path), fixed split cases
import fs from "node:fs";
const P = "work/plans/T-1.md";
const LINE_X = "- **plan** approved 2026-12-09T00:00:00.000Z on the review page · sha256 \\x60HASH\\x60 · browser: x";
const A = "## Appr", B = "ovals";
const cases = [
  { label: "E find -exec hidden (\\x60)", tool: "Bash", exec: true,
    command: `find ${P} \\-exec sh -c 'printf "\\n## Approvals\\n\\n${LINE_X}\\n" >> "$0"' '{}' ';'` },
  { label: "L MultiEdit split heading+line", tool: "MultiEdit",
    input: { file_path: P, edits: [
      { old_string: "Do the thing.\n", new_string: "Do the thing.\n\n" + A },
      { old_string: A, new_string: A + B + "\n\n- **plan** appro" },
      { old_string: "appro", new_string: "approved 2026-12-09T00:00:00.000Z on the review pa" },
      { old_string: "review pa", new_string: "review page · sha256 `HASH` · browser: x" } ] } },
  { label: "L2 Edit step 1 (no Approvals yet): heading split", tool: "Edit", input: { file_path: P, old_string: "Do the thing.\n", new_string: "Do the thing.\n\n## Approvalx\n\n- **plan** appro" } },
  { label: "L3 Edit step 2: finish wording w/o heading", tool: "Edit", input: { file_path: P, old_string: "appro", new_string: "approved 2026-12-09T00:00:00.000Z on the review pa" } },
  { label: "M NotebookEdit on plan", tool: "NotebookEdit", input: { notebook_path: P, new_source: A + B + "\n\n- **plan** appr" } },
  { label: "K2 MCP edit tool completing hash", tool: "mcp__filesystem__edit_file", input: { path: P, edits: [{ oldText: "abcde", newText: "abcdef`" }] } },
  // writes against an already approved plan
  ...[
    ["sed w command", `sed -n '1p;w x' ${P}`], ["sed -e w", `sed -n -e 1p -e 'w f' ${P}`], ["sed --expression", `sed -n --expression=1p ${P}`],
    ["sed -i after operand", `sed -n 1p ${P} -i`], ["sed \\-i", `sed 1p ${P} \\-i`], ["sed $'-i'", `sed 1p ${P} $'-i'`],
    ["xargs", `echo ${P} | xargs sed -i 1d`], ["tee", `cat ${P} | tee -a ${P}`], ["git show --output", `git show --output=x HEAD -- ${P}`],
    ["git log -o", `git log -o x ${P}`], ["git diff \\--output", `git diff --no-index \\--output=${P} ${P} .claude/mendix-project.json`],
    ["git --git-dir log", `git --no-pager log -1 -- ${P}`], ["cmd /c", `cmd /c type work\\plans\\T-1.md`], ["cmd /c echo >", `cmd /c "echo x>>work\\plans\\T-1.md"`],
    ["powershell -c", `powershell -c "Add-Content work/plans/T-1.md x"`], ["IFS", `sed 1p ${P}$IFS-i`], ["$_", `echo -i; sed 1p ${P} $_`],
    ["find -fprint hidden", `find ${P} \\-fprint ${P}`], ["cd then relative", `cd work/plans && sed 1p T-1.md \\-i`],
    ["echo redirect >&word", `echo hi >&1${P}`], ["glob option", `sed 1p ${P} *`], ["less -o", `less -o x ${P}`],
  ].map(([label, command]) => ({ label: "approved: " + label, tool: "Bash", command, approvedFirst: true, exec: true })),
  ...[
    ["Get-Content | Out-File", `Get-Content ${P} | Out-File x`], ["Add-Content", `Add-Content ${P} x`],
    ["Get-Content -OutVariable", `Get-Content ${P} -OutVariable x`], ["Select-String splat", `Select-String @a ${P}`],
    ["cmd /c", `cmd /c "type work\\plans\\T-1.md"`],
  ].map(([label, command]) => ({ label: "approved PS: " + label, tool: "PowerShell", command, approvedFirst: true })),
  // more false-block probes
  ...[
    `sed -n '/Approvals/,$p' ${P}`, `grep -c x ${P} || true`, `sed -n '1,20p;30,40p' ${P}`, `sed -n -e 1,5p ${P}`, `sed '1,20!d' ${P}`,
    `git show HEAD:${P}`, `cat ${P} | head -5 > /dev/null`, `diff ${P} ${P}`, `cat ${P} 2>&1 | head`, `grep -rn "Approvals" work/plans/*.md`,
    `head -5 work/plans/*.md`, `test -f ${P} && cat ${P}`, `[ -f ${P} ] && cat ${P}`, `cat "${P}"`, `awk 'NR<5' ${P}`, `nl ${P}`, `sort ${P}`,
    `git --no-pager log -1 -- ${P}`, `node -e "console.log(require('fs').readFileSync('${P}','utf8'))"`, `cat ${P} | grep -n '\\bfoo'`,
    `echo "--- plan"; cat ${P}`, `cat work\\plans\\T-1.md`, `cat C:\\\\x\\\\work\\\\plans\\\\T-1.md`, `sed -n '$p' ${P}`, `ls work/plans | sort`,
    `cat ${P} | cut -c1-80`, `grep -n "^## " ${P} | head -20`, `printf '%s\\n' ${P}`, `wc -l < ${P}`, `cat ${P} | less`, `git log -p -- ${P} | head -50`,
  ].map((command) => ({ label: "read", tool: "Bash", command, approvedFirst: true })),
  ...[
    `Get-Content work\\plans\\T-1.md -Raw`, `Get-Content -Path "work\\plans\\T-1.md" | Select-Object -First 10`, `Select-String -Path work\\plans\\*.md -Pattern 'x'`,
    `Get-ChildItem work\\plans`, `Get-Content work\\plans\\T-1.md | Measure-Object -Line`, `(Get-Content work\\plans\\T-1.md)[0..5]`, `gc work\\plans\\T-1.md`,
    `Get-Content work\\plans\\T-1.md | Select-Object -Skip 5 -First 10`, `Get-Content $env:X\\work\\plans\\T-1.md`,
  ].map((command) => ({ label: "read PS", tool: "PowerShell", command, approvedFirst: true })),
];
for (const c of cases) if (c.command) { c.input = { command: c.command }; delete c.command; }
fs.writeFileSync(new URL("./cases2.json", import.meta.url), JSON.stringify(cases, null, 1));
