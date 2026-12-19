# vc.sh <workspace> <step> [combine] [-m message]
# Issues the guard's one-use pass as the guard-vc hook would (lib/vc-pass.mjs issuePass), then runs the SHIPPED vc.mjs
# from an unmodified export of the mendix-agentic--v2.39.0 release (git archive), in the workspace. No override of any kind.
P=C:/Users/josh52/AppData/Local/Temp/claude/s/536737672187/scratchpad/s203/rel/plugins/mendix-agentic; ws="$1"; step=$2; how=$3; shift 3
co=$(node -e "const p=require(process.argv[1]+'/.claude/mendix-project.json');console.log(require('path').resolve(process.argv[1],p.checkout||'.'))" "$(cygpath -m "$ws")")
cd "$ws"
G() { git -C "$co" "$@"; }
echo "workspace $ws; checkout $co; $(date '+%F %T %z')"
echo "before: HEAD $(G rev-parse --short=10 HEAD) bare main $(G ls-remote origin refs/heads/main | cut -c1-10) bare notes $(G ls-remote origin refs/notes/mx_metadata | cut -c1-10) changed $(G status --porcelain | wc -l)"
node -e "import('file:///$P/lib/vc-pass.mjs').then(m => m.issuePass('$step', null, '$how' || null, process.cwd()))"
node "$P/skills/version-control/scripts/vc.mjs" $step "$@"; echo "exit=$?"
echo "after: HEAD $(G rev-parse --short=10 HEAD) bare main $(G ls-remote origin refs/heads/main | cut -c1-10) bare notes $(G ls-remote origin refs/notes/mx_metadata | cut -c1-10) changed $(G status --porcelain | wc -l); ahead/behind $(G fetch -q; G rev-list --left-right --count HEAD...@{u} | tr '\t' '/')"
G log -3 --format='  %h %an %ad | %s' --date=format:%T
echo "  HEAD note: $(G notes --ref=mx_metadata show HEAD 2>&1 | tr -d '\n' | cut -c1-160)"
