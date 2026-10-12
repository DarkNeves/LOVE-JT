const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../src',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date,Intl,Error,queueMicrotask,require(name){assert.ok(name in deps,name);return deps[name];}});return exports;}
const month=load('features/finance/financeMonth.ts'),dates=load('utils/date.ts'),entry=load('features/finance/financeEntry.ts',{'../../utils/date':dates});
const {FinanceMonthStore}=load('features/finance/FinanceMonthStore.ts',{'./financeMonth':month});
const query={room_id:'ROOM',view:'mine',from:'2026-10-01',to:'2026-11-01'};
const row={id:'one',title:'Casal',room_id:'ROOM',owner_user_id:'creator',payer_user_id:'partner',payment_method:'cash',scope:'couple',type:'expense',amount_cents:20000,currency:'BRL',occurred_at:'2026-10-04'};
assert.equal(month.matchesFinanceMonth(row,query,'creator'),false);assert.equal(month.matchesFinanceMonth(row,query,'partner'),true);
assert.equal(month.matchesFinanceMonth({...row,payer_user_id:null},query,'creator'),true,'NULL retains legacy attribution');
assert.equal(month.financeTotals([row]).byOwner.get('partner').expense,20000n);
assert.equal(month.financeCashTotals([{...row,payment_method:'credit_card'}]).expense,0n);
assert.equal(month.financeAnalyticTotals(month.financeAnalyticMovements([{...row,payment_method:'credit_card'}])).expense,20000n);
const input={room_id:'ROOM',type:'expense',scope:'couple',title:'Casal',amount_cents:20000,occurred_at:'2026-10-04'};
assert.equal(entry.withFinancePayer(input,'partner','credit_card','creator','partner').payer_user_id,'partner');
assert.throws(()=>entry.withFinancePayer(input,'outsider','cash','creator','partner'));
assert.throws(()=>entry.withFinancePayer(input,'','cash','creator','partner'));
assert.equal(entry.withFinancePayer(input,'','cash','creator','partner',true).payer_user_id,null,'Legacy edit never invents payer');
assert.equal(entry.withFinancePayer({...input,type:'income'},'partner','cash','creator','partner').payer_user_id,null);
async function main(){
 let serverRows=[];const store=new FinanceMonthStore({async listTransactions(){return{transactions:serverRows,next_offset:null};}},'ROOM','creator');
 await store.ensure(query);await store.ensure({...query,view:'couple'});
 const selfPaid={...row,payer_user_id:'creator'};serverRows=[selfPaid];store.acceptSaved(selfPaid);
 assert.equal(store.read(query).transactions.length,1);
 serverRows=[row];store.acceptSaved(row);
 assert.equal(store.read(query).transactions.length,0,'Edit removes old payer attribution immediately');
 assert.equal(store.read({...query,view:'couple'}).transactions[0].payer_user_id,'partner');
 await Promise.resolve();await store.ensure(query);assert.equal(store.read(query).transactions.length,0,'Revalidation cannot resurrect old origin');
 serverRows=[selfPaid];store.acceptSaved(selfPaid);assert.equal(store.read(query).transactions.length,1,'Changing payer back updates warm mine cache');
 const nov={...selfPaid,occurred_at:'2026-11-04'};serverRows=[nov];store.acceptSaved(nov);assert.equal(store.read(query).transactions.length,0,'Old competence cache is invalidated on edit');
 store.deactivate();console.log('PASS: payer attribution/legacy, cash vs generic credit, payload validation, analytic totals and instant cached edit/mine/couple/competence changes.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
