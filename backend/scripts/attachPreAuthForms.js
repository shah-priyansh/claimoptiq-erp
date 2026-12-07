// Links each shipped blank pre-auth form (utils/preauth/library.js) to the
// insurer / TPA master(s) whose name matches. Dry run by default — prints the
// plan and changes nothing; pass --apply to write. Safe to re-run: a form an
// operator uploaded is never replaced (unless --force); a link to an older
// shipped form is moved to the manifest's current one.
//
//   node scripts/attachPreAuthForms.js            # preview
//   node scripts/attachPreAuthForms.js --apply    # write
//
// Requires migration 20261207120000_claim_pre_auth (pre_auth_form_* columns).
const prisma = require('../config/prisma');
const { LIBRARY } = require('../utils/preauth/library');

const APPLY = process.argv.includes('--apply');
const FORCE = process.argv.includes('--force');
const MODELS = { tpa: 'tPA', insurer: 'insuranceCompany' };

(async () => {
  try {
    const masters = {};
    for (const [kind, model] of Object.entries(MODELS)) {
      try {
        masters[kind] = await prisma[model].findMany({
          select: { id: true, name: true, isActive: true, preAuthFormFile: true },
          orderBy: { name: 'asc' },
        });
      } catch (e) {
        // Columns not migrated yet: a preview can still show the matches.
        if (APPLY) throw new Error(`Run "npx prisma migrate deploy" first (${e.message.split('\n').pop()})`);
        masters[kind] = await prisma[model].findMany({ select: { id: true, name: true, isActive: true }, orderBy: { name: 'asc' } });
      }
    }

    const plan = []; // { kind, master, entry }
    const unmatched = [];
    for (const entry of LIBRARY) {
      const hits = masters[entry.kind].filter((m) => entry.match.test(m.name));
      if (!hits.length) unmatched.push(entry);
      for (const m of hits) plan.push({ kind: entry.kind, master: m, entry });
    }

    // A master matched by two forms is ambiguous — skip it and report.
    const byMaster = new Map();
    for (const p of plan) byMaster.set(p.master.id, [...(byMaster.get(p.master.id) || []), p]);
    const conflicts = [...byMaster.values()].filter((ps) => ps.length > 1);
    const conflictIds = new Set(conflicts.map((ps) => ps[0].master.id));

    let written = 0;
    let kept = 0;
    console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} — ${LIBRARY.length} shipped forms\n`);
    for (const { kind, master, entry } of plan) {
      if (conflictIds.has(master.id)) continue;
      const label = `${kind.padEnd(7)} ${master.name}${master.isActive ? '' : ' (inactive)'}`;
      const target = `library/${entry.file}`;
      const isUploaded = master.preAuthFormFile && !master.preAuthFormFile.startsWith('library/');
      if (master.preAuthFormFile === target || (isUploaded && !FORCE)) {
        if (isUploaded) console.log(`  = ${label}  — uploaded form "${master.preAuthFormFile}", kept`);
        kept++;
        continue;
      }
      console.log(`  ${master.preAuthFormFile ? '~' : '+'} ${label}  <- ${entry.file}${master.preAuthFormFile ? ` (was ${master.preAuthFormFile})` : ''}`);
      if (APPLY) {
        await prisma[MODELS[kind]].update({
          where: { id: master.id },
          data: { preAuthFormFile: target, preAuthFormName: entry.name },
        });
      }
      written++;
    }

    if (conflicts.length) {
      console.log('\nSkipped — matched by more than one form (upload manually):');
      for (const ps of conflicts) console.log(`  ! ${ps[0].master.name}: ${ps.map((p) => p.entry.file).join(', ')}`);
    }
    if (unmatched.length) {
      console.log('\nNo matching master (create it, then re-run or upload from the page):');
      for (const e of unmatched) console.log(`  - ${e.kind.padEnd(7)} ${e.file}`);
    }
    console.log(`\n${APPLY ? 'Linked' : 'Would link'} ${written}, kept ${kept}, conflicts ${conflicts.length}, unmatched ${unmatched.length}.`);
  } catch (e) {
    console.error('ERR', e.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
})();
