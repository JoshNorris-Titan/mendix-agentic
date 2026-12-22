#!/usr/bin/env node
// Builds the UI/UX Designer's page: ../reference/page.md. The builder is shared: lib/role-page/build.mjs.
//   node build-page.mjs work/ui-ux-designer/<TICKET>.json work/ui-ux-designer/<TICKET>.html --theme <css> [--css <css>]... [--web <folder>]... [--all-fonts]
import { run } from "../../../lib/role-page/build.mjs";
run("ui-ux-designer");
