// Real React/FinancePage + local API controllers + in-memory PostgreSQL. No real account/network data.
// Runtime: npm install --prefix web/node_modules/.cache/finance-credit-ui --no-save --package-lock=false playwright@1.58.2
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const ts = require('typescript');
const esbuild = require('esbuild');
const { chromium } = require('../node_modules/.cache/finance-credit-ui/node_modules/playwright');
const { setup, load, self, partner } = require('./finance-credit-check-helpers.cjs');
const { creditReadFixture } = require('./finance-credit-read-fixture.cjs');
const homeStage = process.env.FINANCE_CREDIT_HOME_UI === '1';
const integrationStage = process.env.FINANCE_CREDIT_INTEGRATIONS_UI === '1';
const refreshStage = process.env.FINANCE_CREDIT_REFRESH_UI === '1';
const multicardStage = process.env.FINANCE_CREDIT_MULTICARD_UI === '1';
const nubankImageStage = process.env.FINANCE_CREDIT_NUBANK_IMAGE_UI === '1';
const financeUxStage = process.env.FINANCE_VISUAL_UX_UI === '1';
const checklistStage = process.env.FINANCE_EXPENSE_CHECKLIST_UI === '1';
const financeRoundStage = process.env.FINANCE_ROUND_UI === '1';
const ledgerStage = process.env.FINANCE_LEDGER_UI === '1';
const monthSummaryStage = process.env.FINANCE_MONTH_SUMMARY_UI === '1' || ledgerStage || integrationStage || refreshStage || multicardStage || nubankImageStage || checklistStage || financeRoundStage;
const generalStage = process.env.FINANCE_GENERAL_UI === '1';
const interactionStage = process.env.FINANCE_INTERACTION_UI === '1';
const payerStage = process.env.FINANCE_PAYER_UI === '1' || interactionStage || ledgerStage || integrationStage || refreshStage || multicardStage || nubankImageStage || financeUxStage || financeRoundStage;
const visualStage = process.env.FINANCE_CREDIT_VISUAL_UI === '1';
const settlementStage = process.env.FINANCE_CREDIT_SETTLEMENTS_UI === '1';
const refinementStage = process.env.FINANCE_CREDIT_REFINEMENT_UI === '1';
const installmentStage = process.env.FINANCE_CREDIT_INSTALLMENTS_UI === '1';
const purchaseStage = process.env.FINANCE_CREDIT_PURCHASE_UI === '1' || installmentStage || settlementStage || refinementStage || visualStage || homeStage || monthSummaryStage || generalStage || payerStage;
const root = path.resolve(__dirname,'..');
const cache = path.join(root,`node_modules/.cache/finance-credit-ui/${financeRoundStage?'preview-round':checklistStage?'preview-checklist':financeUxStage?'preview-visual-ux':homeStage?'preview-home':'preview'}`);
function loadWeb(file, dependencies={}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{exports,Date,Error,Intl,URLSearchParams,queueMicrotask,require(name){
    assert.ok(name in dependencies,`Unexpected import: ${name}`);return dependencies[name];
  }}); return exports;
}
async function contracts() {
  const dates = loadWeb('src/utils/date.ts');
  const entry = loadWeb('src/features/finance/financeEntry.ts',{'../../utils/date':dates});
  const credit = loadWeb('src/features/finance/financeCredit.ts',{'./financeEntry':entry});
  const { FinanceCreditStore } = loadWeb('src/features/finance/FinanceCreditStore.ts',{'../../utils/date':dates});
  assert.deepEqual(Array.from(credit.CREDIT_ISSUERS,x=>x.name),['Nubank','PicPay','Inter','Outro']);
  const draft = {name:'Meu cartão',issuer:'nubank',last4:'1234',amount:'100,01',closing:'08',due:'15',color:'#abcdef'};
  assert.equal(credit.createCreditCardFields(draft).credit_limit_cents,10001);
  for (const change of [{name:''},{last4:'123'},{amount:'0'},{amount:'1.234,56'},{closing:'32'},{due:'0'},{color:'red'}]) {
    assert.throws(()=>credit.createCreditCardFields({...draft,...change}));
  }
  assert.equal(credit.maskedCreditNumber('1234'),'•••• 1234'); assert.equal(credit.maskedCreditNumber(null),'••••');
  assert.equal(credit.maskedCreditNumber('1234567890'),'••••');
  assert.equal(credit.creditTextColor('#FFFFFF'),'#111111'); assert.equal(credit.creditTextColor('#000000'),'#ffffff');
  assert.equal(credit.creditUtilization('1','0'),0); assert.equal(credit.creditUtilization('500','1000'),50);
  const card = {id:'card',room_id:'ROOM',owner_user_id:self,is_active:true,limit:{credit_limit_cents:'1000',used_limit_cents:'0',available_limit_cents:'1000'}};
  let summaryCalls=0, listCalls=0, detailsCalls=0, resolveList;
  const service = { async getCreditSummary(){summaryCalls++;return {active_count:0,total_outstanding_cents:'0',current_invoices_due_cents:'0',future_installments_cents:'0',available_cash_cents:'0',as_of:'2026-10-08',next_due_on:null};},
    listCreditCards(){listCalls++;return new Promise(resolve=>{resolveList=resolve;});},
    async getCreditCardDetails(){detailsCalls++;return {card,current_invoice_cents:'0',cycle:{},purchases:[],next_offset:null};} };
  const store = new FinanceCreditStore(service,'ROOM',self);
  await Promise.all([store.ensureSummary(),store.ensureSummary()]); await store.ensureSummary();
  assert.equal(summaryCalls,1); assert.equal(listCalls,0); assert.equal(detailsCalls,0,'Entry never loads card details');
  const pending = store.ensureCards(); assert.equal(store.ensureCards(),pending);
  resolveList([card]); await pending; assert.equal(store.read().cards.length,1);
  await Promise.all([store.ensureDetail('card','2026-10-08'),store.ensureDetail('card','2026-10-08')]);
  assert.equal(detailsCalls,1);
  assert.throws(()=>store.acceptSaved({...card,owner_user_id:partner}));
  assert.throws(()=>store.acceptSaved({...card,room_id:'OTHER'}));
  // An older GET cannot overwrite a confirmed edit or resurrect an archived card.
  const stale = store.ensureCards(true); store.acceptSaved({...card,name:'Edited',is_active:false});
  resolveList([card]); await stale;
  assert.equal(store.read().cards.length,0);
  resolveList([{...card,name:'Edited',is_active:false}]); await new Promise(setImmediate);
  assert.equal(store.read().cards.length,0);
  const apiCalls=[];
  const serviceFactory=loadWeb('src/services/finance.ts').createFinanceService;
  const transport={get:async url=>{apiCalls.push(['GET',url]);return{data:[]};},post:async(url,body)=>{apiCalls.push(['POST',url,body]);return{data:card};},
    patch:async(url,body)=>{apiCalls.push(['PATCH',url,body]);return{data:card};},delete:async url=>{apiCalls.push(['DELETE',url]);}};
  const front=serviceFactory(transport);
  await front.getCreditSummary('ROOM');await front.listCreditCards('ROOM');await front.getCreditCardDetails('card','2026-10-08');
  await front.createCreditCard({...credit.createCreditCardFields(draft),room_id:'ROOM'});await front.editCreditCard('card',credit.createCreditCardFields(draft));
  await front.archiveCreditCard('card');await front.removeCreditCard('card');
  assert.ok(apiCalls.every(([,url])=>url.startsWith('/finance/cards')),'No purchase/payment endpoints in Stage 2');
}
async function main() {
  await contracts();
  const fixture=await setup(); const {db,scalar,identity,purchase}=fixture;
  let browser,server,page;
  let apiUserId=self;
  const requests=[],browserErrors=[];
  let failNextSave=false;
  const purchaseFault = { loseResponse: false };
  try {
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610080003_finance_credit_recurring.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610080004_finance_credit_payments_refunds.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610090001_finance_credit_summary_current_future.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610120001_finance_shared_payer.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610120002_finance_credit_integrations.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610120003_finance_credit_fixed_confirmation.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610120004_finance_credit_schedule_existing_recurring.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610120005_finance_nubank_purchase_month.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610120006_finance_expense_checklist.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.resolve(root,'../backend/supabase/migrations/202610120007_finance_expense_checklist_month.sql'),'utf8'));
    const checklistControllers = require('./finance-expense-checklist-fixture.cjs').checklistLayers(db).controllers;
    // Match the browser's existing civil clock; test fixture only.
    await db.exec("create or replace function public.finance_credit_today() returns date language sql stable set search_path='' as $$ select date '2026-10-08'; $$;");
    await identity(self);
    const rpcFields={
      create_finance_shared_credit_purchase:['p_room_id','p_payer_user_id','p_card_id','p_title','p_category_id','p_total_amount_cents','p_purchase_date','p_installment_count','p_idempotency_key'],
      create_finance_credit_fixed:['p_room_id','p_scope','p_card_id','p_title','p_category_id','p_amount_cents','p_starts_on','p_recurrence_day','p_request_key'],
      schedule_finance_credit_recurring:['p_rule_id'],
      list_finance_shared_credit:['p_room_id','p_from','p_to','p_limit','p_offset'],confirm_finance_credit_tracking:['p_tracking_id'],
      pay_finance_credit_invoice:['p_invoice_id','p_idempotency_key'],refund_finance_credit_purchase:['p_purchase_id','p_idempotency_key'],
      get_finance_credit_invoice:['p_invoice_id','p_offset'],list_finance_credit_invoices:['p_card_id','p_offset'],
      list_finance_credit_analytics:['p_room_id','p_from','p_to','p_card_id','p_limit','p_offset'],
      list_finance_credit_invoice_analytics:['p_room_id','p_from','p_to','p_card_id','p_limit','p_offset'],
      get_finance_credit_summary:['p_room_id'],list_finance_credit_cards:['p_room_id'],get_finance_credit_card_details:['p_card_id','p_date'],
      create_finance_credit_card:['p_room_id','p_name','p_issuer_code','p_color_hex','p_last4','p_brand','p_credit_limit_cents','p_closing_day','p_due_day'],
      edit_finance_credit_card:['p_card_id','p_name','p_issuer_code','p_color_hex','p_last4','p_brand','p_credit_limit_cents','p_closing_day','p_due_day'],
      archive_finance_credit_card:['p_card_id'],delete_finance_credit_card:['p_card_id'],
      create_finance_credit_purchase:['p_card_id','p_title','p_category_id','p_total_amount_cents','p_purchase_date','p_installment_count','p_idempotency_key'],
      ensure_finance_credit_recurring:['p_card_id'],ensure_room_credit_recurring:['p_room_id'],
      get_finance_credit_future:['p_card_id','p_date','p_offset','p_horizon'],
      create_finance_credit_recurring:['p_card_id','p_title','p_category_id','p_amount_cents','p_starts_on','p_recurrence_day','p_request_key'],
      edit_finance_credit_recurring:['p_rule_id','p_title','p_category_id','p_amount_cents','p_recurrence_day'],cancel_finance_credit_recurring:['p_rule_id'],
      list_finance_transactions:['p_room_id','p_view','p_from','p_to','p_limit','p_offset'],is_room_member:['p_room_id'],delete_finance_transaction:['p_transaction_id'],
    };
    const supabase={...creditReadFixture(db),async rpc(name,args){
      assert.ok(name in rpcFields); const fields=rpcFields[name];
      try {return {data:await scalar(`select public.${name}(${fields.map((_,i)=>`$${i+1}`).join(',')}) as value`,fields.map(k=>args[k])),error:null};}
      catch(error){return {data:null,error};}
    }};
    const domain=load('domain/finance.ts');
    const creditDomain=load('domain/financeCredit.ts',{'./finance':domain});
    const model=load('models/financeCreditModel.ts',{'../../utils/supabase':{default:supabase}});
    const service=load('services/financeCreditService.ts',{'../domain/finance':domain,'../domain/financeCredit':creditDomain,'../models/financeCreditModel':model});
    const controllers=load('controllers/financeCreditController.ts',{'../domain/finance':domain,'../services/financeCreditService':service});
    let financeControllers;
    if(payerStage){
      const client=require('./finance-payer-read-fixture.cjs').payerWriteFixture(db,supabase);
      const financeModel=load('models/financeModel.ts',{'../../utils/supabase':{default:client}});
      const savingsDomain=load('domain/financeSavings.ts',{'./finance':domain});
      const fixedDomain=load('domain/financeFixed.ts',{'./finance':domain});
      const financeService=load('services/financeService.ts',{'../domain/finance':domain,'../domain/financeSavings':savingsDomain,'../domain/financeFixed':fixedDomain,'../models/financeModel':financeModel});
      financeControllers=load('controllers/financeController.ts',{'../domain/finance':domain,'../services/financeService':financeService});
    }
    fs.mkdirSync(cache,{recursive:true});
    const source=(relative)=>JSON.stringify(path.join(root,relative).replaceAll('\\','/'));
    fs.writeFileSync(path.join(cache,'services.ts'),`import {createFinanceService} from ${source('src/services/finance.ts')};
      import {ApiClient} from ${source('src/services/http.ts')};
      const finance=createFinanceService(new ApiClient('',async()=>null)); export const useAppServices=()=>({finance});`);
    fs.writeFileSync(path.join(cache,'session.ts'),`export const useSessionBootstrap=()=>{const id=(window as any).__fixtureUser??new URLSearchParams(location.search).get('fixtureUser')??'${self}';return{room:{room_id:'ROOM'},userId:id,user:{username:'Maria Silva'},partner:{user_id:id==='${self}'?'${partner}':'${self}',username:'Amor'}};};`);
    fs.writeFileSync(path.join(cache,'main.tsx'),`import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter}from'react-router-dom';
      import{FinancePage}from ${source('src/features/finance/FinancePage.tsx')};
      import ${source('src/styles/tokens.css')};import ${source('src/styles/global.css')};import ${source('src/styles/components.css')};import ${source('src/styles/pages.css')};
      createRoot(document.getElementById('root')!).render(<BrowserRouter><FinancePage/></BrowserRouter>);`);
    if(financeUxStage || financeRoundStage){
      fs.writeFileSync(path.join(cache,'tabs.tsx'),`import React,{useRef}from'react';import{FinancePage}from ${source('src/features/finance/FinancePage.tsx')};import{PageTransition}from ${source('src/components/motion/LoveMotion.tsx')};
        export function MainTabPage({path}:{path:string}){const id=useRef(Math.random());return path==='/app/finance'?<div data-finance-instance={id.current}><FinancePage/></div>:<PageTransition><div style={{height:1900}}><h1>{path}</h1></div></PageTransition>;}`);
      fs.writeFileSync(path.join(cache,'quick.tsx'),'export const QuickCreateSheet=()=>null;');
      fs.writeFileSync(path.join(cache,'main.tsx'),`import React from'react';import{createRoot}from'react-dom/client';import{BrowserRouter}from'react-router-dom';import{AppShell}from ${source('src/layouts/AppShell.tsx')};
        import ${source('src/styles/tokens.css')};import ${source('src/styles/global.css')};import ${source('src/styles/components.css')};import ${source('src/styles/pages.css')};
        createRoot(document.getElementById('root')!).render(<BrowserRouter><AppShell bootReady/></BrowserRouter>);`);
    }
    await esbuild.build({entryPoints:[path.join(cache,'main.tsx')],outdir:path.join(cache,'built'),bundle:true,splitting:true,format:'esm',jsx:'automatic',
      define:{'import.meta.env.PROD':'false'},loader:{'.ttf':'file','.svg':'file'},logLevel:'silent',plugins:[{name:'local-fixtures',setup(build){
        if(financeUxStage || financeRoundStage){build.onResolve({filter:/^\.\/MainTabPage$/},()=>({path:path.join(cache,'tabs.tsx')}));if(!financeRoundStage)build.onResolve({filter:/features\/create\/CreateTogetherPage$/},()=>({path:path.join(cache,'quick.tsx')}));}
        build.onResolve({filter:/\/services\/AppServicesProvider$/},()=>({path:path.join(cache,'services.ts')}));
        build.onResolve({filter:/\/auth\/SessionBootstrapProvider$/},()=>({path:path.join(cache,'session.ts')}));
      }}]});
    const html='<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="/main.css"><body><div id="root"></div><script type="module" src="/main.js"></script></body></html>';
    server=http.createServer(async(req,res)=>{
      try {
        const url=new URL(req.url,'http://localhost');
        if(url.pathname.startsWith('/finance/')) {
          const method=req.method;const recorded={method,path:url.pathname,query:Object.fromEntries(url.searchParams)};requests.push(recorded);
          res.setHeader('Content-Type','application/json');
          if(url.pathname.startsWith('/finance/expense-checklist')) {
            let body='';for await(const chunk of req)body+=chunk;
            const request={body:body?JSON.parse(body):{},query:Object.fromEntries(url.searchParams),params:{id:url.pathname.split('/')[3]},user:{id:apiUserId}};recorded.body=request.body;
            const action=method==='GET'?'list':method==='POST'?'create':method==='DELETE'?'remove':url.pathname.endsWith('/status')?'status':'edit';
            if(action==='list'&&purchaseFault.failChecklistRead){purchaseFault.failChecklistRead=false;res.statusCode=503;res.end(JSON.stringify({error:'Anotações indisponíveis. Tente novamente.'}));return;}
            if(action==='status'&&purchaseFault.failChecklistToggle){purchaseFault.failChecklistToggle=false;await new Promise(r=>setTimeout(r,500));res.statusCode=503;res.end(JSON.stringify({error:'Falha ao marcar. Tente novamente.'}));return;}
            const response={status(code){res.statusCode=code;return this;},json(payload){res.end(JSON.stringify(payload));},send(){res.end();}};
            await checklistControllers[action](request,response,error=>{throw error;});return;
          }
          if(url.pathname.startsWith('/finance/card')) {
            let body='';for await(const chunk of req)body+=chunk;
            const query=Object.fromEntries(url.searchParams),match=url.pathname.match(/^\/finance\/cards\/([^/]+)(\/(?:archive|future|invoices))?$/),ruleMatch=url.pathname.match(/^\/finance\/card-recurring\/([^/]+)(\/(?:cancel|schedule))?$/);
            const invoiceMatch=url.pathname.match(/^\/finance\/card-invoices\/([^/]+)(\/pay)?$/),refundMatch=url.pathname.match(/^\/finance\/card-purchases\/([^/]+)\/refund$/);
            const request={body:body?JSON.parse(body):{},query,params:{cardId:match?.[1],ruleId:ruleMatch?.[1],invoiceId:invoiceMatch?.[1],purchaseId:refundMatch?.[1],trackingId:url.pathname.match(/^\/finance\/card-fixed-tracking\/([^/]+)\/confirm$/)?.[1]},user:{id:apiUserId}};
            recorded.body=request.body;
            let action=url.pathname==='/finance/cards/summary'?'getSummary':url.pathname==='/finance/cards'?(method==='POST'?'createCard':'listCards')
              :match?.[2]==='/future'?'getFuture':match?.[2]?'archiveCard':method==='PATCH'?'editCard':method==='DELETE'?'deleteCard':'getDetails';
            if(url.pathname==='/finance/card-purchases') action=method==='POST'?'createPurchase':'listPurchases';
            if(url.pathname==='/finance/card-installments') action='listInstallments';
            if(url.pathname==='/finance/card-shared-purchases') action='createSharedPurchase';
            if(url.pathname==='/finance/card-shared-installments') action='listSharedInstallments';
            if(url.pathname==='/finance/card-fixed-schedules') action='createFixed';
            if(request.params.trackingId) action='confirmTracking';
            if(url.pathname==='/finance/card-recurring') action=method==='POST'?'createRecurring':'listRecurring';
            if(match?.[2]==='/invoices') action='listInvoices';
            if(invoiceMatch) action=invoiceMatch[2]?'payInvoice':'getInvoice';
            if(refundMatch) action='refundPurchase';
            if(ruleMatch) action=ruleMatch[2]==='/schedule'?'scheduleRecurring':ruleMatch[2]?'cancelRecurring':'editRecurring';
            if(action==='listInvoices'&&purchaseFault.failHistory){purchaseFault.failHistory=false;res.statusCode=503;res.end(JSON.stringify({error:'Histórico indisponível. Tente novamente.'}));return;}
            if(method==='POST'&&url.pathname==='/finance/cards'){
              if(failNextSave){failNextSave=false;res.statusCode=503;res.end(JSON.stringify({error:'Falha simulada. Tente novamente.'}));return;}
              await new Promise(resolve=>setTimeout(resolve,120));
            }
            const response={status(code){res.statusCode=code;return this;},json(payload){
              if(['createPurchase','createRecurring','createSharedPurchase','createFixed','scheduleRecurring','confirmTracking','payInvoice','refundPurchase'].includes(action)&&purchaseFault.loseResponse&&res.statusCode<400){purchaseFault.loseResponse=false;res.statusCode=503;res.end(JSON.stringify({error:'Resposta perdida. Tente novamente.'}));}
              else res.end(JSON.stringify(payload));
            },send(){res.end();}};
            if(settlementStage && ['payInvoice','refundPurchase'].includes(action)) await new Promise(resolve=>setTimeout(resolve,250));
            await controllers[action](request,response,error=>{throw error;});return;
          }
          if(purchaseStage && url.pathname==='/finance/categories') {
            res.end(JSON.stringify({data:(await db.query('select * from public.finance_categories order by name')).rows}));return;
          }
          if(payerStage && /^\/finance\/transactions(?:\/[^/]+)?$/.test(url.pathname)){
            let body='';for await(const chunk of req)body+=chunk;
            const request={body:body?JSON.parse(body):{},query:Object.fromEntries(url.searchParams),params:{transactionId:url.pathname.split('/')[3]},user:{id:apiUserId}};
            recorded.body=request.body;
            const response={status(code){res.statusCode=code;return this;},json(payload){res.end(JSON.stringify(payload));},send(){res.end();}};
            const action=method==='POST'?'createTransaction':method==='PATCH'?'updateTransaction':method==='DELETE'?'deleteTransaction':'listTransactions';
            await financeControllers[action](request,response,error=>{throw error;});return;
          }
          if(purchaseStage && url.pathname==='/finance/transactions') {
            const query=Object.fromEntries(url.searchParams);
            if(method==='POST') {
              let body='';for await(const chunk of req)body+=chunk;const input=JSON.parse(body);recorded.body=input;
              const data=(await db.query('insert into public.finance_transactions(room_id,type,scope,title,category_id,amount_cents,currency,occurred_at) values($1,$2,$3,$4,$5,$6,$7,$8) returning *',
                [input.room_id,input.type,input.scope,input.title,input.category_id,input.amount_cents,input.currency,input.occurred_at])).rows[0];
              res.statusCode=201;res.end(JSON.stringify({data}));return;
            }
            const rows=(await db.query('select * from public.finance_transactions where room_id=$1 and occurred_at >= $2 and occurred_at < $3 and ($4=\'mine\' and owner_user_id=$5 or $4=\'couple\' and scope=\'couple\') order by occurred_at desc,id desc',
              [query.room_id,query.from,query.to,query.view,self])).rows;
            res.end(JSON.stringify({data:{transactions:rows,next_offset:null}}));return;
          }
          if(monthSummaryStage && url.pathname==='/finance/fixed-expenses/occurrences') {
            const q=Object.fromEntries(url.searchParams);
            res.end(JSON.stringify({data:await scalar('select public.list_finance_integrated_scheduled($1,$2,$3) value',[q.room_id,q.month,q.view])}));return;
          }
          if(monthSummaryStage && /^\/finance\/fixed-expenses\/occurrences\/[^/]+\/pay$/.test(url.pathname)) {
            let body='';for await(const chunk of req)body+=chunk;const input=JSON.parse(body);
            res.end(JSON.stringify({data:await scalar('select public.pay_finance_fixed_occurrence($1,$2) value',[url.pathname.split('/')[4],input.paid_on])}));return;
          }
          if((settlementStage || refinementStage || monthSummaryStage) && url.pathname==='/finance/savings') { res.end(JSON.stringify({data:await scalar("select public.get_finance_savings('ROOM') value")}));return; }
          if(refinementStage && url.pathname==='/finance/savings/movements') {
            let body=''; for await(const chunk of req)body+=chunk; const input=JSON.parse(body); recorded.body=input;
            const data=await scalar('select public.move_finance_savings($1,$2,$3,$4,$5) value',[input.room_id,input.month,input.type,input.amount_cents,input.request_id]);
            res.end(JSON.stringify({data}));return;
          }
          const data=url.pathname==='/finance/transactions'?{transactions:[],next_offset:null}
            :url.pathname==='/finance/card-purchases'?{purchases:[],next_offset:null}
            :url.pathname==='/finance/savings'?{account:null,balance_cents:'0',version:'0',history:[]}:[];
          res.end(JSON.stringify({data}));return;
        }
        const file=path.resolve(cache,'built','.'+url.pathname);
        if(url.pathname==='/'||url.pathname==='/finance'||url.pathname.startsWith('/app/')){res.setHeader('Content-Type','text/html');res.end(html);return;}
        assert.ok(file.startsWith(path.join(cache,'built')+path.sep));
        const type=file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream';
        res.setHeader('Content-Type',type);res.end(fs.readFileSync(file));
      }catch(error){res.statusCode=500;res.end(JSON.stringify({error:error.message}));}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const exe=process.env.FINANCE_CHECK_BROWSER||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
    browser=await chromium.launch(exe?{executablePath:exe,headless:true}:{headless:true});
    page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,locale:'pt-BR',timezoneId:'America/Manaus',reducedMotion:'reduce'});
    page.on('pageerror',error=>browserErrors.push(error.message));
    await page.addInitScript(()=>{const RealDate=Date;window.__financeFixtureNow=new RealDate('2026-10-08T12:00:00-04:00').getTime();window.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[window.__financeFixtureNow]));}static now(){return window.__financeFixtureNow;}};});
    const url=`http://127.0.0.1:${server.address().port}${financeUxStage || financeRoundStage?'/app/finance':''}`;
    await page.goto(url);
    if(financeRoundStage){await require('./finance-round-ui-checks.cjs').run({page,fixture,requests,browserErrors,url,cache,loadWeb,controllers});return;}
    if(checklistStage){await require('./finance-expense-checklist-ui-checks.cjs').run({page,fixture,requests,browserErrors,url,cache,purchaseFault,setUser:async id=>{await identity(id);apiUserId=id;}});return;}
    if(financeUxStage){await require('./finance-visual-ux-ui-checks.cjs').run({page,fixture,requests,browserErrors,url,cache});return;}
    if(purchaseStage) {
      await require(nubankImageStage?'./finance-credit-nubank-image-ui-checks.cjs':multicardStage?'./finance-credit-multicard-ui-checks.cjs':refreshStage?'./finance-credit-refresh-ui-checks.cjs':integrationStage?'./finance-credit-integrations-ui-checks.cjs':ledgerStage?'./finance-ledger-ui-checks.cjs':interactionStage?'./finance-interaction-ui-checks.cjs':payerStage?'./finance-payer-ui-checks.cjs':generalStage?'./finance-general-ui-checks.cjs':monthSummaryStage?'./finance-month-summary-ui-checks.cjs':homeStage?'./finance-credit-home-ui-checks.cjs':visualStage?'./finance-credit-visual-ui-checks.cjs':refinementStage?'./finance-credit-refinement-ui-checks.cjs':settlementStage?'./finance-credit-settlements-ui-checks.cjs':installmentStage?'./finance-credit-installments-ui-checks.cjs':'./finance-credit-purchase-ui-checks.cjs').run({page,fixture,requests,browserErrors,purchaseFault,cache,loadWeb,url,controllers,model,setUser:async id=>{await identity(id);apiUserId=id;}});
      return;
    }
    await require('./finance-credit-wallet-ui-checks.cjs').run({page,fixture,requests,browserErrors,cache,setFailSave:()=>{failNextSave=true;}});
  }catch(error){
    if(page){fs.mkdirSync(path.join(cache,'artifacts'),{recursive:true});await page.screenshot({path:path.join(cache,'artifacts/failure.png'),fullPage:true}).catch(()=>{});
      console.error('UI failure state:',(await page.locator('body').innerText()).slice(-3000),browserErrors);}
    throw error;
  }finally{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));await db.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
