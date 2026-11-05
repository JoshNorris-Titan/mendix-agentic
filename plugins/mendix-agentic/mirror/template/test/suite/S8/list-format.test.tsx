/**
 * Gate 3 R2 — a pluggable widget's attribute is formatted by the client's DEFAULT formatter; the
 * cases are in ./list-format.cases.tsx. Their oracle is the real client initialised from the app's
 * build (./client-env.ts), so on an app that has not been built they are one NOT RUN test
 * (../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("R2: list attributes use the client's default formatter", () => import("./list-format.cases.tsx"));
