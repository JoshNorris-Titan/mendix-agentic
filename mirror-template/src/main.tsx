/**
 * The mirror's entry. ONE document either way: the app's own page at `/<Module>/<Page>` with the
 * mirror's controls overlaid in a shadow root (src/app/Chrome.tsx), or that same page alone at
 * `/?render=<Module.Page>`, which is what `shot` loads. See src/app/boot.tsx and src/app/routes.ts.
 */
import { boot } from "./app/boot.tsx";

boot();
