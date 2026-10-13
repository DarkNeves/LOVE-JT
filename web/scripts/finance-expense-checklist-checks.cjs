const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),crypto=require('node:crypto');
const {setup,self,partner,outsider,denied}=require('./finance-credit-check-helpers.cjs');
const {checklistLayers}=require('./finance-expense-checklist-fixture.cjs');
const migration='202610120006_finance_expense_checklist.sql';
function loadStore(){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/features/finance/FinanceExpenseChecklistStore.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date,Error,BigInt,Set,Promise});return exports;}
async function main(){
 const fixture=await setup();const {db,identity,card,purchase,scalar}=fixture;
 try{
  await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations',migration),'utf8'));
  const legacyOctober=crypto.randomUUID(),legacyNovember=crypto.randomUUID();
  await db.query("insert into public.finance_expense_checklist(id,owner_user_id,title,amount_cents,status,completed_at,created_at,updated_at) values($1,$3,'Legacy paid',1690,'done','2026-11-01 03:59+00','2026-11-01 03:59+00','2026-11-02 04:00+00'),($2,$3,'Legacy pending',8200,'pending',null,'2026-11-01 04:01+00','2026-11-03 04:00+00')",[legacyOctober,legacyNovember,self]);
  const legacyBefore=(await db.query('select to_jsonb(t) data from public.finance_expense_checklist t order by id')).rows;
  await db.exec(fs.readFileSync(path.resolve(__dirname,'../../backend/supabase/migrations/202610120007_finance_expense_checklist_month.sql'),'utf8'));
  const legacyAfter=(await db.query('select to_jsonb(t) data from public.finance_expense_checklist t order by id')).rows;
  for(let i=0;i<2;i++){const {competence_month,...preserved}=legacyAfter[i].data;assert.deepEqual(preserved,legacyBefore[i].data);assert.equal(competence_month,legacyAfter[i].data.id===legacyOctober?'2026-10-01':'2026-11-01');}
  await db.query('delete from public.finance_expense_checklist');
  await identity(self);const {service:actualService}=checklistLayers(db);
  const service={...actualService,create:(uid,input)=>actualService.create(uid,{competence_month:'2026-10-01',...input}),list:(uid,month='2026-10-01')=>actualService.list(uid,month)};
  const credit=await card();await purchase(credit.id,15000,1,'isolation');
  await db.query("insert into public.finance_transactions(room_id,type,scope,title,amount_cents,currency,occurred_at) values('ROOM','expense','personal','Real expense',2300,'BRL','2026-10-08'),('ROOM','income','personal','Income',100000,'BRL','2026-10-08')");
  await scalar("select public.create_finance_fixed_expense('ROOM','personal','Fixed',null,8000,12,'2026-10-01') value");
  const financialTables=(await db.query("select tablename from pg_tables where schemaname='public' and tablename like 'finance_%' and tablename <> 'finance_expense_checklist' order by tablename")).rows.map(r=>r.tablename);
  const snapshot=async()=>{
   const result={};for(const table of financialTables)result[table]=await scalar(`select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb) value from public.${table} t`);
   result.cash=await scalar("select coalesce(sum(case when type='income' then amount_cents else -amount_cents end),0)::text value from public.finance_transactions");
   result.category=await scalar("select jsonb_agg(t) value from (select category_id,type,sum(amount_cents)::text amount from public.finance_transactions group by category_id,type order by type,category_id) t");
   return JSON.stringify(result);
  };
  const before=await snapshot();const isolated=await service.create(self,{id:crypto.randomUUID(),title:'Conta isolada',amount_cents:10000});
  assert.equal(await snapshot(),before,'Adding R$100 must leave every ledger/card/invoice/schedule/category/cash unchanged');
  await service.status(self,isolated.id,{status:'done'});assert.equal(await snapshot(),before,'Marking paid must leave every financial table/totals unchanged');await service.remove(self,isolated.id);
  const items=[];for(const [title,amount_cents]of[['YouTube',1690],['Academia',8999],['Água',8200]])items.push(await service.create(self,{id:crypto.randomUUID(),title,amount_cents}));
  const {FinanceExpenseChecklistStore,checklistTotals}=loadStore();
  const api={listExpenseChecklist:()=>service.list(self),createExpenseChecklist:input=>service.create(self,input),editExpenseChecklist:(id,fields)=>service.edit(self,id,fields),setExpenseChecklistStatus:(id,status)=>service.status(self,id,{status}),removeExpenseChecklist:id=>service.remove(self,id)};
  const store=new FinanceExpenseChecklistStore(api,self,'2026-10-01');await store.ensure();
  const totals=(expected)=>assert.equal(JSON.stringify(checklistTotals(store.read().items),(_,v)=>typeof v==='bigint'?v.toString():v),JSON.stringify(expected));
  totals({total:'18889',paid:'0',pending:'18889'});
  let toggle=store.toggle(items[0].id);totals({total:'18889',paid:'1690',pending:'17199'});await toggle;
  await store.toggle(items[1].id);totals({total:'18889',paid:'10689',pending:'8200'});
  await store.toggle(items[0].id);totals({total:'18889',paid:'8999',pending:'9890'});
  assert.equal(store.read().items.find(r=>r.id===items[0].id).completed_at,null);
  assert.equal(store.read().items.at(-1).id,items[1].id);assert.ok(store.read().items.at(-1).completed_at);
  const completed=store.read().items.at(-1).completed_at;await store.edit(items[1].id,{title:'Academia editada',amount_cents:9000});
  assert.equal(store.read().items.find(r=>r.id===items[1].id).status,'done');assert.equal(store.read().items.find(r=>r.id===items[1].id).completed_at,completed);
  const newStore=new FinanceExpenseChecklistStore(api,self,'2026-10-01');await newStore.ensure();assert.equal(newStore.read().items.length,3,'Fresh app reads persistent rows');
  const faultStore=new FinanceExpenseChecklistStore({...api,setExpenseChecklistStatus:async()=>{throw new Error('offline');}},self,'2026-10-01');await faultStore.ensure();const rollback=JSON.stringify(faultStore.read().items);
  await assert.rejects(faultStore.toggle(items[0].id));assert.equal(JSON.stringify(faultStore.read().items),rollback);assert.equal(faultStore.read().mutationError,'offline');
  assert.equal(checklistTotals([{amount_cents:Number.MAX_SAFE_INTEGER,status:'done'},{amount_cents:Number.MAX_SAFE_INTEGER,status:'pending'}]).total,18014398509481982n);
  const duplicate={id:crypto.randomUUID(),title:' Retry ',amount_cents:100};const first=await service.create(self,duplicate);assert.equal((await service.create(self,duplicate)).id,first.id);
  await assert.rejects(service.create(self,{...duplicate,amount_cents:101}),e=>e.status===409);
  for(const input of [{...duplicate,title:' '},{...duplicate,title:'a'},{...duplicate,title:'x'.repeat(161)},{...duplicate,amount_cents:0},{...duplicate,amount_cents:1.1},{...duplicate,amount_cents:Number.MAX_SAFE_INTEGER+1},{...duplicate,owner_user_id:partner},{...duplicate,room_id:'ROOM'},{...duplicate,status:'done'}])assert.throws(()=>service.create(self,input),e=>e.status===400);
  assert.throws(()=>service.list(''),e=>e.status===401);
  await identity(partner);assert.equal((await service.list(partner)).length,0);
  const partnerItem=await service.create(partner,{id:crypto.randomUUID(),title:'Partner private',amount_cents:200});
  assert.equal(partnerItem.owner_user_id,partner);await service.remove(partner,partnerItem.id);
  for(const uid of [partner,outsider]){
   await identity(uid);assert.equal((await db.query('select * from public.finance_expense_checklist')).rows.length,0);
   assert.equal((await db.query('update public.finance_expense_checklist set title=$1 where id=$2 returning id',['Stolen',first.id])).rows.length,0);
   assert.equal((await db.query('delete from public.finance_expense_checklist where id=$1 returning id',[first.id])).rows.length,0);
   await assert.rejects(service.edit(uid,first.id,{title:'Stolen',amount_cents:100}),e=>e.status===404);
   await assert.rejects(service.status(uid,first.id,{status:'done'}),e=>e.status===404);
   await denied(()=>db.query('insert into public.finance_expense_checklist(owner_user_id,title,amount_cents) values($1,$2,100)',[self,'Forged']), '42501');
  }
  await db.exec('reset role');await db.exec('set role anon');await denied(()=>db.query('select * from public.finance_expense_checklist'),'42501');
  await identity(self);await denied(()=>db.query("update public.finance_expense_checklist set owner_user_id=$1 where id=$2",[partner,first.id]),'42501');
  await denied(()=>db.query("update public.finance_expense_checklist set completed_at=now() where id=$1",[first.id]),'42501');
  await denied(()=>db.query("insert into public.finance_expense_checklist(title,amount_cents,created_at) values('Audit',100,now())"),'42501');
  await denied(()=>db.query("insert into public.finance_expense_checklist(title,amount_cents) values('A',100)"),'23514');
  await denied(()=>db.query("insert into public.finance_expense_checklist(title,amount_cents) values('Bad',9007199254740992)"),'23514');
  await identity('');await identity(self);assert.equal((await service.list(self)).length,4,'Login preserves original owner notes');
  await store.remove(items[1].id);totals({total:'9890',paid:'0',pending:'9890'});
  await service.remove(self,first.id);await service.remove(self,first.id);
  // A slow initial read must not overwrite a new note; overlapping toggles are serialized per item.
  let release;const race=new FinanceExpenseChecklistStore({...api,listExpenseChecklist:()=>new Promise(r=>release=r)},self,'2026-10-01');const reading=race.ensure();
  const added=await race.create({id:crypto.randomUUID(),competence_month:'2026-10-01',title:'Added during read',amount_cents:100});release([]);await reading;
  assert.ok(race.read().items.some(r=>r.id===added.id));release(await service.list(self));await new Promise(setImmediate);
  assert.ok(race.read().ready);assert.ok(race.read().items.some(r=>r.id===added.id));
  let finish;const serialized=new FinanceExpenseChecklistStore({...api,setExpenseChecklistStatus:()=>new Promise(r=>finish=r)},self,'2026-10-01');await serialized.ensure();
  const pending=serialized.toggle(items[0].id);await serialized.toggle(items[0].id);assert.equal(serialized.read().items.find(r=>r.id===items[0].id).status,'done');finish({...items[0],status:'done',completed_at:new Date().toISOString()});await pending;
  const count=(await service.list(self)).length;
  await db.query("insert into public.finance_expense_checklist(title,amount_cents,competence_month) select 'Paged '||s,1,date '2026-10-01' from generate_series(1,1101) s");
  const all=await service.list(self);assert.equal(all.length,count+1101);assert.equal(new Set(all.map(r=>r.id)).size,all.length,'Every page contributes to the complete isolated totals');
  await db.query('delete from public.finance_expense_checklist');
  const yt=await service.create(self,{id:crypto.randomUUID(),title:'YouTube',amount_cents:1690});await service.status(self,yt.id,{status:'done'});
  await service.create(self,{id:crypto.randomUUID(),title:'Água',amount_cents:8200});
  assert.equal((await service.list(self,'2026-11-01')).length,0,'New month starts empty without removing October');
  await service.create(self,{id:crypto.randomUUID(),title:'Academia',amount_cents:8999,competence_month:'2026-11-01'});
  const monthTotals=async month=>JSON.stringify(checklistTotals(await service.list(self,month)),(_,v)=>typeof v==='bigint'?v.toString():v);
  assert.equal(await monthTotals('2026-10-01'),JSON.stringify({total:'9890',paid:'1690',pending:'8200'}));
  assert.equal(await monthTotals('2026-11-01'),JSON.stringify({total:'8999',paid:'0',pending:'8999'}));
  await service.status(self,yt.id,{status:'pending'});assert.equal(await monthTotals('2026-11-01'),JSON.stringify({total:'8999',paid:'0',pending:'8999'}));
  assert.throws(()=>service.edit(self,yt.id,{title:'Move',amount_cents:1690,competence_month:'2026-11-01'}),e=>e.status===400);
  for(const bad of ['2026-11','2026-11-02','2026-13-01','0000-01-01',undefined])assert.throws(()=>actualService.list(self,bad),e=>e.status===400);
  await denied(()=>db.query("update public.finance_expense_checklist set competence_month=date '2026-11-01' where id=$1",[yt.id]),'42501');
  await db.exec('reset role');await denied(()=>db.query("update public.finance_expense_checklist set competence_month=date '2026-11-01' where id=$1",[yt.id]),'23514');
  console.log('PASS: 007 preserves every old field/timestamp/status and maps Brazilian midnight to the correct month; October/November empty/history/paid/pending separated, no moves, validated civil months and unchanged RLS.');
  console.log('PASS: new migration; real backend CRUD/idempotent retry/validation; owner-only RLS read/write/anonymous/audit protection; persistence/login; exact fixture totals and >safe aggregate; optimistic immediate toggle/rollback/stale GET/concurrent toggle; R$100 create+paid leaves ALL financial tables/cash/categories/cards/invoices/Programados unchanged.');
 }finally{await db.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
