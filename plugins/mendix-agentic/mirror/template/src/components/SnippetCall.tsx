/**
 * SnippetCall — Studio Pro *Snippet call* (Pages$SnippetCallWidget). The compiler inlines the
 * snippet's widgets in a Fragment (no element of its own), with ids `p.{Module.Snippet}.{name}`
 * (deployment/web/pages/Account.Login.js → snippetCall1; measured on 11.12.2). The widgets come from
 * fixtures/snippets/<Snippet>.json (`node fixtures/pull-model.mjs snippets <Snippet>`) and are
 * interpreted like a page (src/pages/render.tsx).
 *
 * Not reproduced: snippet parameters. A call with parameter mappings throws rather than render the
 * snippet's widgets against the wrong object (none was seen at 2026-10-14).
 */
import type { ReactNode } from "react";
import type { ModelJson } from "../context.ts";
import { SnippetScope } from "../layouts/scope.tsx";
import { renderSnippetWidgets } from "../pages/render.tsx";
import type { UniversalProps } from "./universal.ts";

const SNIPPETS = import.meta.glob<unknown>("../../fixtures/snippets/*.json", { eager: true, import: "default" });

export interface SnippetCallProps extends UniversalProps {
  /** The model's `snippetCall`: `{ $Type: "Pages$SnippetCall", snippet: "<Module.Snippet>", parameterMappings: [] }`. */
  snippetCall: ModelJson;
  tabIndex?: number;
}

export function SnippetCall(props: SnippetCallProps): ReactNode {
  const call = props.snippetCall as { snippet?: string; parameterMappings?: unknown[] };
  const snippet = call.snippet;
  if (typeof snippet !== "string") throw new Error(`SnippetCall "${props.name}": snippetCall has no snippet name`);
  if ((call.parameterMappings ?? []).length > 0) {
    throw new Error(`SnippetCall "${props.name}": ${snippet} takes parameters, which the mirror does not map yet`);
  }
  const model = SNIPPETS[`../../fixtures/snippets/${snippet}.json`];
  if (model === undefined) throw new Error(`SnippetCall "${props.name}": no fixture for ${snippet} (node fixtures/pull-model.mjs snippets ${snippet})`);
  return <SnippetScope snippet={snippet}>{renderSnippetWidgets(snippet, model)}</SnippetScope>;
}
