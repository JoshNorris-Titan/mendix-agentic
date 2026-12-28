export const meta = {
  name: 'model-review',
  description: 'Review levels 4-5: parallel model-reviewer agents, one per angle; or adjudicate the findings the main session disputes',
  whenToUse: 'Called by the code-reviewer skill at review level 4 or 5. Run once with mode "review", judge the findings in the main session, then run again with mode "adjudicate" only if some findings are disputed.',
  phases: [
    { title: 'Review', detail: 'one mendix-agentic:model-reviewer per angle, in parallel' },
    { title: 'Adjudicate', detail: 'one mendix-agentic:adjudicator per disputed finding' },
  ],
}

// args (review):     { mode: 'review', ticket, ticketFile?, planPath, base?, tier, level: 4|5, angles: [2 or 3 strings], projectFacts?: string, manualChanges?: string, changeList?: string }
// projectFacts: what `node lib/settings.mjs review` prints in the workspace (house style, rule files, naming rules,
// email list), passed through word for word. Missing: each reviewer gets them itself.
// args (adjudicate): { mode: 'adjudicate', ticket, projectFacts?: string, disputes: [{ id, finding, reviewerEvidence, refutation }] }
// The script never sees the plan's approach or decision log, and never passes them on.
// Reports come back as the agents wrote them (plain text): the Code Reviewer shows every finding unsoftened.

const a = args || {}
const mode = a.mode || 'review'

if (mode === 'review') {
  const level = Number(a.level)
  const angles = Array.isArray(a.angles) ? a.angles.filter(s => typeof s === 'string' && s.trim()) : []
  if (level !== 4 && level !== 5) throw new Error('model-review: level must be 4 or 5 (levels 1-3 use one reviewer through the Agent tool)')
  if (!a.planPath) throw new Error('model-review: planPath is required')
  if (!a.tier) throw new Error('model-review: tier is required (cosmetic | logic | risk surface)')
  const want = level === 4 ? 2 : 3
  if (angles.length !== want) throw new Error(`model-review: level ${level} needs exactly ${want} angles (from the level pick at the end of the build, else the plan); got ${angles.length}`)

  phase('Review')
  const reports = await parallel(angles.map((angle, i) => () => {
    const others = angles.filter((_, j) => j !== i)
    const prompt = [
      `Review this change to the Mendix app.`,
      ``,
      `Ticket: ${a.ticket || '(none)'}`,
      `Ticket text: ${a.ticketFile || '(no ticket file: say so in your report)'}. Read it yourself first.`,
      `Plan file: ${a.planPath}. Read only the Summary and acceptance criteria ("What Josh approved" in an older plan), Requirements, Out of scope and Documents sections, and its Demo line.`,
      `Base (the commit the ticket started from): ${a.base || '(not given: work it out from the history)'}`,
      `Tier: ${a.tier}`,
      `Level: ${level}`,
      `Your angle: ${angle}`,
      `Other reviewers own: ${others.join('; ')}. Anything you see in their angles goes under NOTED.`,
      ...(a.projectFacts
        ? [``, `Project facts (read every rule file named here in full; the project's rules win over your checklist):`, String(a.projectFacts).trim(), ``]
        : [`Project facts: not given. Run node "\${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" review in the workspace and read every rule file it names.`]),
      `Done by hand in Studio Pro: ${a.manualChanges || 'nothing reported'}`,
      ...(a.changeList ? [`The parent's change list (a claim: read each element live before trusting its line): ${a.changeList}`] : []),
      ``,
      `Return your report in your agent definition's Report format, as plain text.`,
    ].join('\n')
    return agent(prompt, {
      agentType: 'mendix-agentic:model-reviewer',
      label: `review: ${angle}`,
      phase: 'Review',
    })
  }))

  const reviews = []
  const missing = []
  reports.forEach((r, i) => (r ? reviews.push({ angle: angles[i], report: r }) : missing.push(angles[i])))
  if (missing.length) log(`No report for: ${missing.join('; ')}. Rerun those angles before judging.`)
  return { mode, ticket: a.ticket || null, tier: a.tier, level, reviews, missing }
}

if (mode === 'adjudicate') {
  const disputes = Array.isArray(a.disputes) ? a.disputes : []
  if (!disputes.length) throw new Error('model-review: adjudicate needs at least one dispute')
  disputes.forEach((d, i) => {
    if (!d || !d.finding || !d.refutation) throw new Error(`model-review: dispute ${i + 1} needs finding and refutation`)
  })

  phase('Adjudicate')
  const rulings = await pipeline(disputes, (d, _item, i) => {
    const prompt = [
      `One disputed review finding. Settle it from the live model.`,
      ``,
      `Finding (as the reviewer wrote it):`,
      d.finding,
      ``,
      `Reviewer's evidence:`,
      d.reviewerEvidence || '(none given)',
      ``,
      `Builder's refutation:`,
      d.refutation,
      ``,
      ...(a.projectFacts ? [``, `Project facts (the project's rule files win over the reviewer's checklist; read them yourself if the dispute turns on one):`, String(a.projectFacts).trim()] : []),
      ``,
      `Rule: finding stands, finding rejected, or cannot be settled from the model. Give the evidence in one or two lines.`,
    ].join('\n')
    return agent(prompt, {
      agentType: 'mendix-agentic:adjudicator',
      label: `adjudicate: ${d.id || i + 1}`,
      phase: 'Adjudicate',
    })
  })

  const out = []
  const missing = []
  rulings.forEach((r, i) => {
    const id = disputes[i].id || String(i + 1)
    r ? out.push({ id, ruling: r }) : missing.push(id)
  })
  if (missing.length) log(`No ruling for: ${missing.join(', ')}. Rerun or escalate to Josh.`)
  return { mode, ticket: a.ticket || null, rulings: out, missing }
}

throw new Error(`model-review: unknown mode "${mode}" (use "review" or "adjudicate")`)
