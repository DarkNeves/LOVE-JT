const assert = require('node:assert/strict');
const { setup, denied, load, self, partner } = require('./finance-credit-check-helpers.cjs');
async function main() {
  const { db, scalar, identity, card, purchase, category } = await setup();
  try {
    await identity(self);
    await db.exec("insert into public.finance_transactions(room_id,type,title,amount_cents,occurred_at) values ('ROOM','income','Saldo',80000,'2026-10-01')");
    await scalar("select public.move_finance_savings('ROOM','2026-10-01','deposit',10000,'44444444-4444-4444-8444-444444444444') as value");
    const cash = await scalar('select sum(amount_cents) as value from public.finance_transactions');
    const savings = await scalar("select public.get_finance_savings('ROOM') as value");
    const own = await card();
    const result = await purchase(own.id);
    assert.deepEqual(result.installments.map(i => i.amount_cents), [3334,3334,3333]);
    assert.equal(result.installments.reduce((sum,i) => sum + BigInt(i.amount_cents), 0n), 10001n);
    assert.deepEqual(result.invoices.map(i => i.reference_month), [10,11,12]);
    assert.deepEqual(result.installments.map(i => i.competence_date), ['2026-10-01','2026-11-01','2026-12-01']);
    assert.deepEqual(result.limit, { credit_limit_cents: '200000', used_limit_cents: '10001', available_limit_cents: '189999' });
    assert.equal((await purchase(own.id)).purchase.id, result.purchase.id);
    await denied(() => purchase(own.id,10002), 'PVC02');
    await denied(() => purchase(own.id,10001,2), 'PVC02');
    await denied(() => purchase(own.id,10001,3,'request','2026-10-09'), 'PVC02');
    await denied(() => purchase(own.id,10001,3,'request','2026-10-08',category,'Changed'), 'PVC02');
    const single = await purchase(own.id,99,1,'single');
    assert.equal(single.installments.length, 1); assert.equal(single.installments[0].amount_cents, 99);
    assert.equal(single.invoices[0].id, result.invoices[0].id, 'Existing cycle reused');
    assert.equal(Number(await scalar('select count(*) as value from public.finance_credit_invoices where card_id=$1', [own.id])), 3);
    assert.equal((await purchase(own.id,1,1,'after','2026-10-09')).invoices[0].reference_month, 11);
    const limitCard = await card(200000);
    const debt = await purchase(limitCard.id,60000,6,'debt');
    assert.equal(debt.limit.available_limit_cents,'140000', 'Full installment purchase commits credit');
    await denied(() => purchase(limitCard.id,140001,1,'over'), 'PVC01');
    assert.equal((await purchase(limitCard.id,140000,1,'exact')).limit.available_limit_cents,'0');
    // Parallel calls go through actual PostgreSQL RPCs. PGlite serializes its single connection;
    // real multi-connection lock behavior is supported by row/advisory locks in the migration.
    const concurrentCard = await card(100);
    const attempts = await Promise.allSettled([purchase(concurrentCard.id,60,1,'one'),purchase(concurrentCard.id,60,1,'two')]);
    assert.equal(attempts.filter(r => r.status === 'fulfilled').length,1);
    assert.equal(attempts.find(r => r.status === 'rejected').reason.code,'PVC01');
    const retries = await Promise.all([purchase(concurrentCard.id,20,1,'retry'),purchase(concurrentCard.id,20,1,'retry')]);
    assert.equal(retries[0].purchase.id,retries[1].purchase.id);
    const otherCard = await card(); await denied(() => purchase(otherCard.id), 'PVC02', 'Key cannot be reused across cards');
    for (const [cents,count] of [[0,1],[-1,1],[1,2],[100,0],[100,121],['9007199254740992',1]]) {
      await denied(() => purchase(otherCard.id,cents,count,'invalid'), '23514');
    }
    await denied(() => purchase(otherCard.id,1,1,'bad-category','2026-10-08','55555555-5555-4555-8555-555555555555'), '23514');
    const incomeCategory = await scalar("select id as value from public.finance_categories where code='salary'");
    await denied(() => purchase(otherCard.id,1,1,'income-cat','2026-10-08',incomeCategory), '23514');
    const yearCard = await card(100000,31,5);
    const year = await purchase(yearCard.id,10001,3,'year','2026-12-31');
    assert.deepEqual(year.invoices.map(i => i.closes_on), ['2026-12-31','2027-01-31','2027-02-28']);
    assert.deepEqual(year.invoices.map(i => i.due_on), ['2027-01-05','2027-02-05','2027-03-05']);
    const shortCard = await card(100,28,29);
    const short = await purchase(shortCard.id,3,3,'short','2026-02-28');
    assert.deepEqual(short.invoices.map(i => i.reference_month),[2,3,4]);
    assert.equal(short.invoices[0].due_on,short.invoices[1].due_on);
    const hugeCard = await card(Number.MAX_SAFE_INTEGER);
    const huge = await purchase(hugeCard.id,Number.MAX_SAFE_INTEGER,3,'huge');
    assert.equal(huge.installments.reduce((sum,i) => sum + BigInt(i.amount_cents),0n),BigInt(Number.MAX_SAFE_INTEGER));
    assert.equal(huge.limit.used_limit_cents,String(Number.MAX_SAFE_INTEGER));
    // Private/system/shared category rules, using the original Finance catalog.
    await db.exec('reset role');
    const privateCategory = await scalar("insert into public.finance_categories(code,name,type,room_id,owner_user_id,scope) values ('private','Private','expense','ROOM',$1,'personal') returning id as value", [partner]);
    const sharedCategory = await scalar("insert into public.finance_categories(code,name,type,room_id,owner_user_id,scope) values ('shared','Shared','expense','ROOM',$1,'couple') returning id as value", [partner]);
    await identity(self);
    await denied(() => purchase(otherCard.id,1,1,'private','2026-10-08',privateCategory),'23514');
    await purchase(otherCard.id,1,1,'shared','2026-10-08',sharedCategory);
    // Inject a failure after the purchase, cycles and first installment have been inserted.
    const counts = async () => Promise.all(['purchases','invoices','installments'].map(t => scalar(`select count(*) as value from public.finance_credit_${t}`)));
    const before = await counts();
    await db.exec('reset role');
    await db.exec(`create function public.fail_credit_test() returns trigger language plpgsql as $$ begin
      if new.installment_number=2 then raise exception 'Injected failure'; end if; return new; end; $$;
      create trigger fail_credit_test before insert on public.finance_credit_installments for each row execute function public.fail_credit_test();`);
    await identity(self); await denied(() => purchase(otherCard.id,10001,3,'rollback','2027-05-01'),'P0001');
    assert.deepEqual(await counts(),before,'Failed second installment rolls back purchase, cycles and all installments');
    await db.exec('reset role'); await db.exec('drop trigger fail_credit_test on public.finance_credit_installments; drop function public.fail_credit_test();');
    await identity(self);
    assert.equal((await purchase(otherCard.id,10001,3,'rollback','2027-05-01')).installments.length,3,'Failed key can be retried');
    const beforeClosed = await counts();
    await db.exec('reset role');
    await db.query("update public.finance_credit_invoices set status='closed' where card_id=$1 and reference_year=2026 and reference_month=11", [own.id]);
    await identity(self);
    await denied(() => purchase(own.id,3,3,'closed-cycle'), 'PVC04');
    assert.deepEqual(await counts(), beforeClosed, 'Closed future cycle also rolls back earlier inserted installments');
    assert.equal(await scalar('select sum(amount_cents) as value from public.finance_transactions'),cash);
    assert.equal(Number(await scalar('select count(*) as value from public.finance_transactions')),1);
    assert.deepEqual(await scalar("select public.get_finance_savings('ROOM') as value"),savings,'Credit never changes cash or savings');
    // Exercise actual domain -> service -> model RPC contract without credentials.
    const finance = load('domain/finance.ts');
    const domain = load('domain/financeCredit.ts', { './finance':finance });
    const calls = [];
    const model = load('models/financeCreditModel.ts', { '../../utils/supabase': { default: { async rpc(name,args) {
      calls.push({name,args}); return {data:result,error:null};
    } } } });
    const service = load('services/financeCreditService.ts', { '../domain/finance':finance,
      '../domain/financeCredit':domain,'../models/financeCreditModel':model });
    const input = { card_id:own.id,title:' Compra ',category_id:category,total_amount_cents:10001,
      purchase_date:'2026-10-08',installment_count:3,idempotency_key:'request' };
    assert.equal((await service.createPurchase(input,self)).purchase.id,result.purchase.id);
    assert.equal(calls[0].name,'create_finance_credit_purchase');
    assert.equal(calls[0].args.p_title,'Compra'); assert.equal(calls[0].args.p_owner_user_id,undefined);
    for (const change of [{owner_user_id:partner},{scope:'couple'},{total_amount_cents:1.5},{installment_count:0},
      {purchase_date:'2026-02-30'},{idempotency_key:''},{title:'x'.repeat(161)},{category_id:null}]) {
      await assert.rejects(() => service.createPurchase({...input,...change},self));
    }
    await assert.rejects(() => service.createPurchase(input,''),error => error.status===401);
    const cardInput = {room_id:'ROOM',name:'Test',issuer_code:'test',credit_limit_cents:100,closing_day:8,due_day:15};
    for (const change of [{owner_user_id:partner},{is_active:false},{color_hex:'red'},{last4:'123a'},
      {credit_limit_cents:0},{credit_limit_cents:Number.MAX_SAFE_INTEGER+1},{closing_day:32},{due_day:1.5}]) {
      assert.throws(() => domain.parseCreateCreditCard({...cardInput,...change}));
    }
    assert.equal(domain.parseCreateCreditCard(cardInput).last4,null);
    // Controller responses preserve the existing API envelope and never expose database details.
    const controller = load('controllers/financeCreditController.ts', { '../domain/finance':finance,
      '../services/financeCreditService':service });
    const response = { code:200, body:null, status(code) { this.code=code; return this; }, json(body) { this.body=body; } };
    await controller.createPurchase({body:input,user:{id:self}},response,error => { throw error; });
    assert.equal(response.code,201); assert.equal(response.body.data.purchase.id,result.purchase.id);
    await controller.createPurchase({body:input},response,error => { throw error; });
    assert.equal(response.code,401);
    const failedController = load('controllers/financeCreditController.ts', { '../domain/finance':finance,
      '../services/financeCreditService':{async createPurchase() { throw {code:'PVC02',details:'private identifier'}; }} });
    await failedController.createPurchase({body:input,user:{id:self}},response,error => { throw error; });
    assert.equal(response.code,409); assert.equal(response.body.details,undefined);
    console.log('PASS: 1x/instalments, exact cents, full credit commitment, limits, same-user idempotency, private categories, future cycles, RPC contracts and atomic rollback; cash/savings unchanged');
  } finally { await db.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
