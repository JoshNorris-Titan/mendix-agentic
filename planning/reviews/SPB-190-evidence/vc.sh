# vc.sh <checkout> <step> [combine] [-m message]: issues the guard's pass as guard-vc would, then runs the proof copy's vc.mjs there
P=C:/Users/josh52/AppData/Local/Temp/claude/s/536737672187/scratchpad/sp/plug/plugins/mendix-agentic; cd "$1"; step=$2; how=$3; shift 3
git branch --show-current > /dev/null
echo "before: HEAD $(git rev-parse --short=10 HEAD) server $(git ls-remote origin refs/heads/main | cut -c1-10) changed $(git status --porcelain | wc -l)"
node -e "import('file:///$P/lib/vc-pass.mjs').then(m => m.issuePass('$step', null, '$how' || null, process.cwd()))"
node "$P/skills/version-control/scripts/vc.mjs" $step "$@"; echo "exit=$?"
echo "after: HEAD $(git rev-parse --short=10 HEAD) server $(git ls-remote origin refs/heads/main | cut -c1-10) changed $(git status --porcelain | wc -l); ahead/behind $(git fetch -q; git rev-list --left-right --count HEAD...@{u} | tr '\t' '/')"
git log -3 --format='  %h %an | %s'
echo "  note: $(git notes --ref=mx_metadata show HEAD | tr -d '\n' | cut -c1-200)"
