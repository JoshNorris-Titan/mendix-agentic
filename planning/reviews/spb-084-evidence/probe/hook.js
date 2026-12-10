// usage: node hook.js <label> <markerfile>; appends "<label> <event> <tool>" to the marker
const fs = require('fs'); let s = '';
process.stdin.on('data', d => s += d).on('end', () => {
  let o = {}; try { o = JSON.parse(s) } catch {}
  fs.appendFileSync(process.argv[3], `${process.argv[2]} ${o.hook_event_name || '?'} ${o.tool_name || ''}\n`);
});
