import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { assertSupportedNode, readJsonFile, readTextFile, readBoundedFile } from './runtime.mjs';
import { MAX_JSON_INPUT_BYTES } from '../web/packet-constants.js';
import { studyScorecard, trialScorecard } from '../web/forecast-studies.js';
import { closureEvidence, sourceAudit, resolutionReport } from '../web/forecast-sources.js';
import { coverageAudit, verifyCoverage } from '../web/forecast-coverage.js';
import { parseCoverageReport, parseLedger } from '../web/packet-parse.js';
import { appendEvent, reopenReviewedClosure, emptyLedger, verifyLedger, compareHandoff, prepareHandoffAdvance, report, MAX_LEDGER_BYTES } from '../web/forecast-ledger.js';

const usage = `node tools/forecast-register.mjs DATABASE COMMAND [arguments]
  init
  register ID PACKET.json RECEIPT.json
  supersede PREDECESSOR_ID NEW_ID PACKET.json RECEIPT.json REASON
  revisions [AS_OF]
  plan-resolution ID HORIZON PLAN.json
  resolution-report ID HORIZON [AS_OF]
  seal-trial PLAN.json
  list-trials [AS_OF]
  trial-report TRIAL_ID [AS_OF]
  seal-study PLAN.json
  list-studies [AS_OF]
  study-report STUDY_ID [AS_OF]
  source-audit [AS_OF]
  coverage [AS_OF]
  verify-coverage AUDIT.json
  observe ID HORIZON CAPTURE.json [SOURCE_ARTIFACT]
  adjudicate ID HORIZON OBSERVATION_SHA256 REASON
  withdraw ID HORIZON OBSERVATION_SHA256 REASON
  review ID REVIEWER LESSON FOLLOW_UP
  assign ID REVIEW_SEQ ACTOR OWNER DUE_AT NOTE
  close ID REVIEW_SEQ ACTOR NOTE [HORIZON OBSERVATION_SHA256]
  reopen ID REVIEW_SEQ ACTOR NOTE
  closure-evidence [AS_OF]
  reopen-closure ID REVIEW_SEQ CLOSE_EVENT_HASH ACTOR NOTE
  follow-ups [AS_OF]
  report [AS_OF]
  verify
  backup
  restore BACKUP.json
  compare-handoff BACKUP.json
  advance-handoff BACKUP.json REVIEWED_LOCAL_HEAD REVIEWED_INCOMING_HEAD

Output is JSON. A restore requires a new or empty workspace. Use empty for a null head. Capture URLs remain local metadata.`;
const arity = {'seal-trial':[1],'list-trials':[0,1],'trial-report':[1,2],'plan-resolution':[3],'resolution-report':[2,3],init:[0],register:[3],supersede:[5],revisions:[0,1],coverage:[0,1],'seal-study':[1],'list-studies':[0,1],'study-report':[1,2],'source-audit':[0,1],'verify-coverage':[1],observe:[3,4],adjudicate:[4],withdraw:[4],review:[4],
  'closure-evidence':[0,1],'reopen-closure':[5],assign:[6],close:[4,6],reopen:[4],'follow-ups':[0,1],report:[0,1],verify:[0],backup:[0],restore:[1],'compare-handoff':[1],'advance-handoff':[3]};

async function commandFor(type,[id,...args]) {
  if (type === 'reopen-closure') return commandFor('reopen',[id,args[0],args[2],args[3]]);
  if (type === 'plan-resolution') {
    const plan = await readJsonFile(args[1],MAX_JSON_INPUT_BYTES);
    const keys = ['definition','primaryUrl','reserveUrl','deadline'];
    if (Object.keys(plan).length !== keys.length || !keys.every(key=>Object.hasOwn(plan,key))) {
      throw new Error('A resolution plan contains exactly definition, primaryUrl, reserveUrl and deadline.');
    }
    return {type,id,horizon:args[0],definition:plan.definition,primaryUrl:plan.primaryUrl,reserveUrl:plan.reserveUrl,deadline:plan.deadline};
  }
  if (type === 'seal-trial') {
    const plan = await readJsonFile(id,MAX_JSON_INPUT_BYTES);
    const keys = ['id','question','horizon','pairs'];
    if (Object.keys(plan).length !== keys.length || !keys.every(key=>Object.hasOwn(plan,key))) {
      throw new Error('A trial plan contains exactly id, question, horizon and pairs.');
    }
    return {type,id:plan.id,question:plan.question,horizon:plan.horizon,pairs:plan.pairs};
  }
  if (type === 'seal-study') {
    const plan = await readJsonFile(id,MAX_JSON_INPUT_BYTES);
    const keys = ['id','question','horizon','members'];
    if (Object.keys(plan).length !== keys.length || !keys.every(key=>Object.hasOwn(plan,key))) {
      throw new Error('A study plan contains exactly id, question, horizon and members.');
    }
    return {type,id:plan.id,question:plan.question,horizon:plan.horizon,members:plan.members};
  }
  if (type === 'register' || type === 'supersede') {
    const [packetPath,receiptPath] = type === 'register' ? args : args.slice(1);
    const [packet,receipt] = await Promise.all([readJsonFile(packetPath,MAX_JSON_INPUT_BYTES),readJsonFile(receiptPath,65536)]);
    return type === 'register' ? {type,id,packet,receipt} :
      {type,id:args[0],predecessorId:id,packet,receipt,reason:args[3]};
  }
  if (type === 'observe') {
    const observation = {type,id,horizon:args[0],capture:await readTextFile(args[1],16384)};
    if (args[2]) observation.artifact = (await readBoundedFile(args[2],65536)).toString('base64');
    return observation;
  }
  if (type === 'review') return {type,id,reviewer:args[0],lesson:args[1],followUp:args[2]};
  if (['assign','close','reopen'].includes(type)) {
    if (!/^[1-9][0-9]{0,2}$/.test(args[0])) throw new Error('Use the positive review sequence from the follow-up queue.');
    const common = {type,id,reviewSeq:Number(args[0]),actor:args[1]};
    if (type === 'assign') return {...common,owner:args[2],dueAt:args[3],note:args[4]};
    if (type === 'close') return {...common,note:args[2],horizon:args[3] ?? null,observationId:args[4] ?? null};
    return {...common,note:args[2]};
  }
  return {type,id,horizon:args[0],observationId:args[1],reason:args[2]};
}

async function run(path,type,args) {
  if (!path || path === ':memory:' || !Object.hasOwn(arity,type) || !arity[type].includes(args.length)) throw new Error(usage);
  const create = type === 'init' || type === 'restore';
  const readOnly = ['report','revisions','follow-ups','coverage','verify-coverage','verify','backup','compare-handoff','source-audit','closure-evidence','list-studies','study-report','list-trials','trial-report','resolution-report'].includes(type);
  if (!create && !existsSync(path)) throw new Error('Workspace does not exist. Use init first.');
  let imported, command, savedCoverage;
  if (['restore','compare-handoff','advance-handoff'].includes(type)) {
    imported = parseLedger(await readTextFile(args[0],MAX_LEDGER_BYTES + 1));
    if (type === 'restore') await verifyLedger(imported);
  } else if (type === 'verify-coverage') {
    savedCoverage = parseCoverageReport(await readTextFile(args[0],MAX_LEDGER_BYTES));
  } else if (!create && !readOnly) command = await commandFor(type,args);

  const db = new DatabaseSync(path,{readOnly,timeout:10000});
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    db.exec(readOnly ? 'BEGIN' : 'BEGIN IMMEDIATE');
    const table = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name='forecast_register_v2'").get();
    if (!table) {
      if (!create || db.prepare('SELECT name FROM sqlite_schema LIMIT 1').get()) throw new Error('Expected an empty forecast register database.');
      db.exec('CREATE TABLE forecast_register_v2 (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL) STRICT');
      db.prepare('INSERT INTO forecast_register_v2 VALUES(1,?)').run(JSON.stringify(emptyLedger()));
    }
    const ledger = parseLedger(db.prepare('SELECT body FROM forecast_register_v2 WHERE id=1').get().body);
    let result;
    if (type === 'compare-handoff') result = await compareHandoff(ledger,imported);
    else if (type === 'advance-handoff') {
      const [localHead,incomingHead] = args.slice(1).map(head => head === 'empty' ? null : head);
      const applied = await prepareHandoffAdvance(ledger,imported,{localHead,incomingHead});
      if (applied.changed) db.prepare('UPDATE forecast_register_v2 SET body=? WHERE id=1').run(JSON.stringify(applied.ledger));
      result = {changed:applied.changed,addedEvents:applied.addedEvents,events:applied.ledger.events.length,head:applied.ledger.head};
    } else if (type === 'trial-report') result = await trialScorecard(ledger,args[0],args[1]);
    else if (type === 'study-report') result = await studyScorecard(ledger,args[0],args[1]);
    else if (type === 'resolution-report') result = await resolutionReport(ledger,args[0],args[1],args[2]);
    else if (type === 'closure-evidence') result = await closureEvidence(ledger,args[0]);
    else if (type === 'source-audit') result = await sourceAudit(ledger,args[0]);
    else if (type === 'coverage') result = await coverageAudit(ledger,args[0]);
    else if (type === 'verify-coverage') result = await verifyCoverage(ledger,savedCoverage);
    else if (['report','revisions','follow-ups','list-studies','list-trials'].includes(type)) {
      const audit = await report(ledger,args[0]);
      if (type === 'list-trials') result = {asOf:audit.asOf,trials:audit.trials ?? []};
      else if (type === 'list-studies') result = {asOf:audit.asOf,studies:audit.studies};
      else if (type === 'revisions') result = {asOf:audit.asOf,revisions:audit.revisions};
      else result = type === 'report' ? audit : {asOf:audit.asOf,followUps:audit.followUps};
    }
    else if (type === 'backup' || type === 'verify' || type === 'init') {
      await verifyLedger(ledger);
      result = type === 'backup' ? ledger : {verified:true,events:ledger.events.length,head:ledger.head};
    } else {
      if (type === 'restore') {
        await verifyLedger(ledger);
        if (ledger.events.length) throw new Error('Restore requires an empty workspace.');
      }
      const next = type === 'reopen-closure' ? await reopenReviewedClosure(ledger,command,args[2]) :
        imported ?? await appendEvent(ledger,command);
      db.prepare('UPDATE forecast_register_v2 SET body=? WHERE id=1').run(JSON.stringify(next));
      result = {events:next.events.length,head:next.head};
    }
    db.exec('COMMIT');
    return result;
  } finally { db.close(); } // SQLite rolls back incomplete transactions on close or process exit.
}
try {
  assertSupportedNode();
  const [path,type,...args] = process.argv.slice(2);
  if (path === '--help' && !type) console.log(usage);
  else {
    const json = JSON.stringify(await run(path,type,args));
    process.stdout.write(type === 'backup' ? json : json + '\n');
  }
} catch (error) {
  console.error('Forecast register: ' + error.message);
  process.exitCode = 2;
}
