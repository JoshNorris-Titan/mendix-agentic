/** `npm run dematerialize -- <Page>` — see ./materialize.mjs, which holds both directions. */
import { run } from "./materialize.mjs";

process.exit(await run("dematerialize", process.argv.slice(2)));
