// The parts of a prove-version run, in order. The ones that take the mouse come last, together.
import { access, errors, microflows, reads, writes } from "./parts/everyday.mjs";
import { background, clash, design, json, nanoflows, session, together } from "./parts/rare.mjs";
import { faulty, running, sharing } from "./parts/screen.mjs";
export const PARTS = [reads, writes, errors, access, microflows, background, json, design, session, running, sharing, faulty, nanoflows, clash, together];
