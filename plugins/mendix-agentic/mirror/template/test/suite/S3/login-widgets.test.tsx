/**
 * S3 — Toggle show password and Accessibility helper against their real `.mjs` (the cases are in
 * ./login-widgets.cases.tsx; they need the app's build, ../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("S3 login-page marketplace widgets", () => import("./login-widgets.cases.tsx"));
