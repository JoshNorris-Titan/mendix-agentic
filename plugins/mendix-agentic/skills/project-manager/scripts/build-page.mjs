#!/usr/bin/env node
// Builds the Project Manager's page: ../reference/page.md. The builder is shared: lib/role-page/build.mjs.
//   node build-page.mjs work/project-manager/<TICKET>.json work/project-manager/<TICKET>.html
import { run } from "../../../lib/role-page/build.mjs";
run("project-manager");
