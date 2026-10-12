// Reproduce stale monthly analytics after a different credit read materializes a charge.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
let instant=new Date('2026-10-08T12:00:00-04:00').getTime();
class Clock extends Date{constructor(...args){super(...(args.length?args:[instant]));}static now(){return instant;}}
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../src',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date:Clock,Intl,Error,queueMicrotask,require(name){assert.ok(name in deps,name);return deps[name];}});return exports;}
const dates=load('utils/date.ts'),{FinanceCreditStore}=load('features/finance/FinanceCreditStore.ts',{'../../utils/date':dates});
const range=['2026-10-01','2026-11-01'];
const card={id:'card',owner_user_id:'self',room_id:'ROOM',is_active:true,limit:{credit_limit_cents:'10000',used_limit_cents:'0',available_limit_cents:'10000'}};
const row={id:'purchase',installment_id:'installment',owner_user_id:'self',card_id:'card',title:'Academia - Total Pass',category_id:'health',amount_cents:8990,purchase_date:'2026-10-08',competence_date:range[0],installment_number:1,installment_count:1,recurring_rule_id:'rule'};
async function main(){
 let actual=[],reads=0;
 const service={listCreditCards:async()=>[card],getCreditSummary:async()=>({active_count:1,total_outstanding_cents:'0',current_invoices_due_cents:'0',future_installments_cents:'0',available_cash_cents:'10000',as_of:'2026-10-08'}),
  listCreditInstallments:async(input)=>{reads++;if(input.card_id){actual=[row];return{installments:actual,next_offset:null,materialized_cards:[card]};}return{installments:actual,next_offset:null,materialized_cards:[]};},
  getCreditCardDetails:async()=>{actual=[row];return{card,current_invoice_cents:'0',cycle:{},purchases:[],next_offset:null,materialized_card:card};}};
 const store=new FinanceCreditStore(service,'ROOM','self');await store.ensureCards();await store.ensurePeriod(...range);
 assert.equal(store.readPeriod(...range).installments.length,0);
 await store.ensureInvoiceMonth('card',range[0]);
 assert.ok(store.read().analyticVersion>0,'A card-month read must announce materialized_cards to the monthly ledger');
 await store.ensurePeriod(...range);assert.equal(store.readPeriod(...range).installments[0].title,row.title);
 actual=[];const other=new FinanceCreditStore(service,'ROOM','self');await other.ensureCards();await other.ensurePeriod(...range);
 await other.ensureDetail('card','2026-10-08');assert.ok(other.read().analyticVersion>0,'Materialization must be signalled even if wallet credit keeps the used limit unchanged');
 await other.ensurePeriod(...range);assert.equal(other.readPeriod(...range).installments.length,1);
 actual=[];let cards=[card];const external=new FinanceCreditStore({...service,listCreditCards:async()=>cards},'ROOM','self');
 await external.ensureCards();await external.ensurePeriod(...range);
 actual=[row];cards=[{...card,limit:{...card.limit,used_limit_cents:'8990',available_limit_cents:'1010'}}];
 await external.ensureCards(true);assert.ok(external.read().analyticVersion>0,'Updated card metadata must invalidate a previously loaded empty monthly ledger');
 await external.ensurePeriod(...range);assert.equal(external.readPeriod(...range).installments.length,1);
 actual=[];const settled=new FinanceCreditStore({...service,getCreditCardDetails:async()=>{actual=[row];return{card,current_invoice_cents:'0',cycle:{closes_on:'2026-10-31'},purchases:[row],next_offset:null};}},'ROOM','self');
 await settled.ensureCards();await settled.ensurePeriod(...range);await settled.ensureDetail('card','2026-10-08');
 assert.ok(settled.read().analyticVersion>0,'A real installment visible in details cannot remain absent from a cached monthly ledger just because it was settled');
 await settled.ensurePeriod(...range);assert.equal(settled.readPeriod(...range).installments.length,1);
 let resolveOld,firstRead=true;
 const racing=new FinanceCreditStore({...service,listCreditInstallments:()=>{if(firstRead){firstRead=false;return new Promise(resolve=>{resolveOld=resolve;});}return Promise.resolve({installments:[row],next_offset:null,materialized_cards:[]});},
  getCreditCardDetails:async()=>({card,current_invoice_cents:'0',cycle:{closes_on:'2026-10-31'},purchases:[row],next_offset:null})},'ROOM','self');
 await racing.ensureCards();const pending=racing.ensurePeriod(...range);await racing.ensureDetail('card','2026-10-08');
 resolveOld({installments:[],next_offset:null,materialized_cards:[]});await pending;await racing.ensurePeriod(...range);
 assert.equal(racing.readPeriod(...range).installments.length,1,'An old in-flight monthly response cannot discard the settled installment visible in details');
 const before=reads;await store.ensurePeriod(...range);assert.equal(reads,before,'Ordinary immediate refresh shares the cache');
 instant=new Date('2026-10-08T23:59:55-04:00').getTime();await store.ensurePeriod(...range);const midnightReads=reads;
 instant=new Date('2026-10-09T00:00:05-04:00').getTime();await store.ensurePeriod(...range);assert.equal(reads,midnightReads+1,'A new civil day must check due recurrences even inside the 30-second cache');
 console.log('PASS: materialized_cards from card-month reads, explicit detail materialization with unchanged used limit, changed card metadata invalidates monthly rows, shared cache and next-day revalidation inside TTL.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
