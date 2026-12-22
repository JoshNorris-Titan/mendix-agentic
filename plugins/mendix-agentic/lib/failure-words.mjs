// The only words the failure log keeps from a message (lib/failures.mjs shortError, SPB-193): what error messages and the
// suite's refusals are made of. Anything else in a message, a name, a value, a path, becomes "…". Before adding a word,
// ask whether it could be someone's data: no business words (customer, invoice, salary), no first names (mark, grant, bill).
export const WORDS = new Set(`
a about access action actions activity after again agent agents all allowed already also an and another answer answered any app
application applied applying approval approve approved approves are argument arguments array as ask asked asks association associations
at attribute attributes available back backend bad be because been before being between blocked boolean branch brief build builder
builds but by call called calls can cancelled cannot can't cascade change changed changes check checked checker checkout checks
claude claude's cli closed code command commands comment commit commits committed compilation compile configuration conflict
connect connected connection constant constructor container content context could couldn't create created creates creating
current data database date default delete deleted denied depth describe details diagnostics did didn't different directly directory
disk docker document document's documents does doesn't domain don't done duplicate each editable editor element elements else
empty end ended entity enumeration error errors event exceeded exception execute existing exists expected expired export
expression failed failing fails failure feature fetch field fields file files find first fix flow folder for forbidden forbidden
format found from full function gate get git give gives go goes got guard guess guessing handler hands hands-off has have head here
hook id identifier if import in index inside install installed instead integer interactive internal into invalid is isn't it its
java javascript jira job josh json key keys kind latest layout length level limit limits line lines list local lock locked long
loaded main make makes mapping marketplace maximum may mcp memory mendix merge message method microflow minimum mismatch
missing model module module's modules more move mpr must mx mxcli name named names nanoflow navigation needs network new no node none
not nothing null number object of off on once one only open opens operation operations option optional or other out outside
output outward overwrite own page pages parameter parameters parse part partially pass passed path patch payload ped
pending permission persistent pg plan plans platform please port post present pro problem problems process project project's
properties property protected pull push queue read readable reads read-only received record refused refuses refusing reload
refresh remove rename renaming replace report reports request requests required resolve resolved response restore result
results retry return returned review reviewer role roles round route rule run running runs runtime same save saved schema scope
screen script scripts security send sent server service session set setting settings sets shell should sign signed since skill skip
skipped snippet so some something started state status step still stop stopped string studio subagent subagents succeeded
success such suite suite's support supported supports switch syntax system task template text than that the their them then there
they this ticket time timed timeout to token too tool tools transaction true false try type types unable unauthorized undefined
unexpected unique unknown unnamed unrecognized unresolved unsupported until up update updated updates updating url use used user
uses using valid validation value valued value's values variable vc version versions violated violation wait waits was wasn't
when where whether which widget with without word wording words work workflow works workspace would write writes writing written
wrong xpath yet you lisp glob input rather through pushes commits control later form finding let board app's econnrefused econnreset range caption collection objects children documentation variables rejected remote
aborted due succeeded layout failed skills contents payloads xpath constraint password credentials authorization expired authentication
`.trim().split(/\s+/));
