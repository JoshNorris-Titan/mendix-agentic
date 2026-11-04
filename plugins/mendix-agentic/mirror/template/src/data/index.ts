/**
 * Data, expressions and roles (S4) — what S5 imports.
 *
 *   <MirrorRuntime page="Shop.Reports">…</MirrorRuntime>     installs session, evaluator, resolver
 *   findUnresolved(document) / UNRESOLVED_SELECTOR            detects the ⚠ unresolved marker
 *   chooseRole / withRole / roleParam                         the ?role= switch
 *   caseParam / pageCases / CASE_PARAM                        the ?case= switch (a page opened more than one way)
 *   COMPILED_GATES / APP_GATES / gateFor / roleAllowed        the role-gate table (build-stale; APP_GATES adds proposed access)
 *   actionFor / actionExecutable                              the roles allowed to run each compiled action (same table)
 *   createWorld / installDocumentWorld / ObjectSession        the D6 session outside React (M5 P1)
 *   databaseRetrieve / DATABASE_READ_POLICY                    the one database-read seam (M5 P1)
 *
 * Node-only extras live in ./gates-build.ts (buildGateTable, gateTableStaleness) — never import it
 * from browser code.
 */
export { MirrorRuntime, UnresolvedBanner, useMirrorRuntimeParts, type MirrorRuntimeProps } from "./MirrorRuntime.tsx";
export { createRuntime, formatAttribute, isUserRole, storeFor, DEFAULT_ROLE, type MirrorRuntimeParts, type MirrorScope, type RuntimeOptions } from "./runtime.ts";
export { chooseRole, roleParam, withRole, type RoleChoice } from "./session.ts";
export { CASE_PARAM, caseParam, pageCases, type CaseCarrier } from "./cases.ts";
export { actionExecutable, actionFor, APP_GATES, COMPILED_GATES, gateFor, roleAllowed, type ActionEntry, type ActionGate, type Gate, type GateTable } from "./gates.ts";
export { SAMPLE_DATA, bindingFor, type Binding, type Dataset, type PageData } from "./dataset.ts";
export { DataStore, isMirrorObject, ObjectView, parseDate, type MirrorObject, type RawObject } from "./store.ts";
export { createWorld, documentWorld, installDocumentWorld, MirrorWorld, STORAGE_KEY, type WorldOptions, type WorldStatus, type WorldStorage } from "./world.ts";
export { ObjectSession, SessionReadOnlyError, type MemberValue, type Savepoint, type SessionSnapshot } from "./object-session.ts";
export { databaseRetrieve, DATABASE_READ_POLICIES, DATABASE_READ_POLICY, type DatabaseReadPolicy } from "./read-policy.ts";
export { appDomain, DomainModel, type AttributeInfo, type AssociationInfo, type EntityInfo } from "./domain.ts";
export {
  findUnresolved,
  UnresolvedRegistry,
  UNRESOLVED_ATTR,
  UNRESOLVED_CLASS,
  UNRESOLVED_ENTRY_ATTR,
  UNRESOLVED_SELECTOR,
  UNRESOLVED_TEXT,
  type UnresolvedEntry,
  type UnresolvedFinding,
  type UnresolvedKind,
} from "./unresolved.ts";
