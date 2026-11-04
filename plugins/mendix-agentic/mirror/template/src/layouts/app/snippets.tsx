/**
 * THE APP'S OWN SNIPPETS IN THE ENGINE'S LAYOUTS — app content, not machinery. Starts empty.
 *
 * Atlas Core's layouts (../AtlasLayouts.tsx) place snippets whose widgets depend on the app: the
 * Feedback tab (`Atlas_Core.FeedbackWidget`, a pluggable widget with the app's own feedback id) and
 * the language selector (`Atlas_Core.LanguageSelectorWidget`, `..._Dark`: a data view over the
 * signed-in user with the checkout's Combo box). The layout renders each one from this table, by the
 * snippet's qualified name, inside the snippet's widget-id scope (`l.{Snippet}.{name}`); a snippet
 * with no entry shows as an `unmodelled: Pages$SnippetCallWidget` marker.
 *
 * A component here renders the snippet's widgets only (a snippet call compiles to a Fragment, no
 * element of its own), reproduced from the compiled layout (`deployment/web/layouts/<Layout>.js`,
 * `snippetCallN`):
 *
 *   export const APP_SNIPPETS = {
 *     "Atlas_Core.LanguageSelectorWidget": () => <DataView name="dataView1" labelWidth={3}>…</DataView>,
 *   };
 *
 * The file is optional: a mirror without it renders every such snippet as the marker.
 */
import type { ComponentType } from "react";

export const APP_SNIPPETS: Readonly<Record<string, ComponentType>> = {};
