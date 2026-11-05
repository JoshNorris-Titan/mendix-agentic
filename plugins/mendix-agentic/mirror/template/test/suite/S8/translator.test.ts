/**
 * S8's translator change: composites seed to their components, and a Datagrid's columns seed to an
 * array prop holding JSX — the cases are in ./translator.cases.ts. The translator loads the component
 * library, whose system texts read the app's build (deployment/web/index.js), so on an app that has
 * not been built they are one NOT RUN test (../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("translator: composites and Datagrid columns", () => import("./translator.cases.ts"));
