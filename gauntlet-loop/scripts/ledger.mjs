#!/usr/bin/env node
/**
 * ledger.mjs — run state and the termination invariants.
 *
 * The ledger, not the conversation, is the source of truth for round count, spend, slot mappings,
 * and ε trajectory. An orchestrator that trusts its own memory of "how many rounds have we done"
 * is exactly how a loop runs to 40 rounds convinced it's on round 3.
 *
 * On cost: dollar-denominated API spend is not observable from inside a running skill, so this
 * enforces the proxy — sub-agent spawns, rounds, wall-clock — and says so rather than implying a
 * guarantee it cannot deliver. A true dollar cap has to be set at the platform level.
 *
 * Requires: node >=18. No dependencies.
 *
 * Exit codes:
 *   0   continue looping
 *   10  TERMINATE — success (candidate won two blind adjudications with swapped slots)
 *   20  ESCALATE  — an invariant tripped; hand back to the human operator
 *   64  usage error
 *
 * Usage:
 *   node ledger.mjs init   --max-rounds 5 --max-spawns 20 --epsilon 0.02 --epsilon-metric diffRatio
 *   node ledger.mjs slots  --round 1
 *   node ledger.mjs record --round 1 --verdict slot_y --epsilon-value 0.31 --spawns 3 \
 *                          --defect "Contact shadows terminate abruptly at 2px"
 *   node ledger.mjs check
 *   node ledger.mjs show
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import path from 'node:path';

import { parseArgs } from './_capture.mjs';

// The subcommand is the first non-flag token, so `--file x init` and `init --file x` both work.
const args = parseArgs(process.argv.slice(2));
const command = args._[0];
const file = path.resolve(args.file ?? 'gauntlet/ledger.json');

const EXIT = { CONTINUE: 0, SUCCESS: 10, ESCALATE: 20, USAGE: 64 };

async function load() {
  if (!existsSync(file)) {
    console.error(`no ledger at ${file} — run: ledger.mjs init`);
    process.exit(EXIT.USAGE);
  }
  return JSON.parse(await readFile(file, 'utf8'));
}

async function save(ledger) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(ledger, null, 2));
}

/**
 * Evaluate every termination invariant against current state.
 * Returns { state, reason, detail } — never mutates.
 */
function evaluate(ledger) {
  const { config, rounds } = ledger;
  const last = rounds[rounds.length - 1];

  if (!last) return { state: 'CONTINUE', reason: 'no rounds recorded yet' };

  // Success requires TWO wins with swapped slot order. A single win is as likely to be position
  // bias as genuine quality, and stopping early on a false win is the loop's costliest error.
  if (last.confirmationRun) {
    const prior = rounds[rounds.length - 2];
    const slotsSwapped = prior?.slotMapping?.slot_x !== last.slotMapping?.slot_x;

    if (!slotsSwapped) {
      return {
        state: 'CONTINUE',
        reason: 'confirmation ran with the SAME slot order as the round it confirms — it tests nothing. Re-run it with the slots swapped.',
        detail: { slotMapping: last.slotMapping },
      };
    }
    if (last.candidateWon && prior?.candidateWon) {
      return {
        state: 'SUCCESS',
        reason: 'candidate won two blind adjudications with swapped slot order',
        detail: { rounds: rounds.length },
      };
    }
    return {
      state: 'CONTINUE',
      reason: 'confirmation did not reproduce the win with swapped slots — the earlier win was position bias. Continue remediating.',
      detail: { unresolvedDefect: last.defect ?? prior?.defect },
    };
  }

  if (last.candidateWon && !last.confirmationRun) {
    return {
      state: 'CONTINUE',
      reason: 'candidate won — run a confirmation adjudication with swapped slots before terminating',
      detail: { nextAction: 'spawn a fresh critic with slots swapped, then record --confirmation' },
    };
  }

  const buildRounds = rounds.filter((r) => !r.confirmationRun);
  if (buildRounds.length > config.maxRounds) {
    return {
      state: 'ESCALATE',
      reason: `round ceiling reached (${buildRounds.length} > ${config.maxRounds})`,
      detail: { unresolvedDefect: last.defect },
    };
  }

  if (last.artifactDelta === false) {
    return {
      state: 'ESCALATE',
      reason: 'no-op round: the builder produced no artifact delta',
      detail: { unresolvedDefect: last.defect },
    };
  }

  // Diminishing returns needs TWO consecutive sub-ε rounds. One flat round is common and often
  // precedes a breakthrough; two in a row means the loop is buying noise.
  const measured = buildRounds.filter((r) => typeof r.epsilonDelta === 'number');
  if (measured.length >= 2) {
    const [a, b] = measured.slice(-2);
    if (Math.abs(a.epsilonDelta) < config.epsilon && Math.abs(b.epsilonDelta) < config.epsilon) {
      return {
        state: 'ESCALATE',
        reason: `diminishing returns: |Δ${config.epsilonMetric}| < ${config.epsilon} for two consecutive rounds`,
        detail: { deltas: [a.epsilonDelta, b.epsilonDelta], unresolvedDefect: last.defect },
      };
    }
  }

  const spawns = rounds.reduce((s, r) => s + (r.spawns ?? 0), 0);
  if (spawns > config.maxSpawns) {
    return {
      state: 'ESCALATE',
      reason: `spawn ceiling reached (${spawns} > ${config.maxSpawns})`,
      detail: { unresolvedDefect: last.defect },
    };
  }

  if (config.wallClockMs) {
    const elapsed = Date.now() - new Date(ledger.startedAt).getTime();
    if (elapsed > config.wallClockMs) {
      return {
        state: 'ESCALATE',
        reason: `wall-clock ceiling reached (${Math.round(elapsed / 1000)}s > ${Math.round(config.wallClockMs / 1000)}s)`,
        detail: { unresolvedDefect: last.defect },
      };
    }
  }

  return {
    state: 'CONTINUE',
    reason: 'no invariant tripped',
    detail: { round: buildRounds.length, spawns, lastDefect: last.defect },
  };
}

function report(verdict) {
  console.log(JSON.stringify(verdict, null, 2));
  if (verdict.state === 'SUCCESS') {
    console.error('\nTERMINATE: success. Report the winning artifact and round count.');
    process.exit(EXIT.SUCCESS);
  }
  if (verdict.state === 'ESCALATE') {
    console.error(`\nESCALATE to the human operator: ${verdict.reason}`);
    console.error('Do NOT relax the quality bar to manufacture a win. Report what was achieved and what remains.');
    process.exit(EXIT.ESCALATE);
  }
  process.exit(EXIT.CONTINUE);
}

switch (command) {
  case 'init': {
    const ledger = {
      kind: 'gauntlet-ledger',
      startedAt: new Date().toISOString(),
      goal: args.goal ?? null,
      bar: args.bar ?? null,
      modality: args.modality ?? null,
      config: {
        maxRounds: Number(args['max-rounds'] ?? 5),
        maxSpawns: Number(args['max-spawns'] ?? 20),
        epsilon: Number(args.epsilon ?? 0.02),
        epsilonMetric: args['epsilon-metric'] ?? 'diffRatio',
        wallClockMs: args['wall-clock-ms'] ? Number(args['wall-clock-ms']) : null,
        costNote: 'Dollar API spend is not observable from inside the run; spawns/rounds/wall-clock are the enforced proxy.',
      },
      rounds: [],
    };
    await save(ledger);
    console.log(JSON.stringify(ledger, null, 2));
    break;
  }

  case 'slots': {
    // Randomized per round. Inheriting last round's assignment lets a biased judge be
    // consistently biased in the same direction, which looks like a stable signal.
    const ledger = await load();
    const candidateFirst = randomInt(2) === 0;
    const mapping = candidateFirst
      ? { slot_x: 'candidate', slot_y: 'reference' }
      : { slot_x: 'reference', slot_y: 'candidate' };
    ledger.pendingSlots = { round: Number(args.round ?? ledger.rounds.length + 1), mapping };
    await save(ledger);
    console.log(JSON.stringify(ledger.pendingSlots, null, 2));
    console.error('Write the artifacts to these slots. The critic must never be told this mapping.');
    break;
  }

  case 'record': {
    const ledger = await load();
    const round = Number(args.round ?? ledger.rounds.length + 1);
    const mapping = ledger.pendingSlots?.mapping ?? null;
    const verdict = args.verdict ?? null; // "slot_x" | "slot_y"

    if (verdict && !mapping) {
      console.error('a verdict was recorded but no slot mapping exists — run: ledger.mjs slots --round N');
      process.exit(EXIT.USAGE);
    }

    const epsilonValue = args['epsilon-value'] !== undefined ? Number(args['epsilon-value']) : null;
    const priorMeasured = ledger.rounds.filter((r) => typeof r.epsilonValue === 'number').pop();
    const epsilonDelta = epsilonValue !== null && priorMeasured
      ? Number((priorMeasured.epsilonValue - epsilonValue).toFixed(6))
      : null;

    const gates = {};
    for (const g of args._gate ?? []) {
      const [name, status] = String(g).split('=');
      gates[name] = status ?? 'unknown';
    }

    const entry = {
      round,
      timestamp: new Date().toISOString(),
      criticMode: args['critic-mode'] ?? 'binary',
      criticContext: args['critic-context'] ?? 'fresh',
      confirmationRun: Boolean(args.confirmation),
      slotMapping: mapping,
      verdict,
      candidateWon: verdict && mapping ? mapping[verdict] === 'candidate' : null,
      defect: args.defect ?? null,
      gates,
      artifactDelta: args['no-artifact-delta'] ? false : true,
      epsilonMetric: args['epsilon-metric'] ?? ledger.config.epsilonMetric,
      epsilonValue,
      epsilonDelta,
      spawns: Number(args.spawns ?? 0),
      toolInvocations: Number(args['tool-invocations'] ?? 0),
      wallClockMs: Date.now() - new Date(ledger.startedAt).getTime(),
      degradations: args._degradation ?? [],
    };

    ledger.rounds.push(entry);
    delete ledger.pendingSlots;
    await save(ledger);

    console.error(`recorded round ${round}: ${entry.candidateWon === null ? 'no verdict' : entry.candidateWon ? 'candidate won' : 'candidate lost'}`);
    report(evaluate(ledger));
    break;
  }

  case 'check':
    report(evaluate(await load()));
    break;

  case 'show': {
    const ledger = await load();
    console.log(JSON.stringify(ledger, null, 2));
    break;
  }

  default:
    console.error('usage: ledger.mjs <init|slots|record|check|show> [--file gauntlet/ledger.json] ...');
    console.error('  init   --max-rounds 5 --max-spawns 20 --epsilon 0.02 --epsilon-metric diffRatio');
    console.error('  slots  --round N');
    console.error('  record --round N --verdict slot_x --epsilon-value 0.31 --spawns 3 --defect "..."');
    console.error('  record --round N --confirmation --verdict slot_y   (the swapped-slot re-run)');
    console.error('  check');
    console.error('  show');
    process.exit(EXIT.USAGE);
}
