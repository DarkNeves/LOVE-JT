// Executes the authenticated model's bounded PostgREST reads against offline PostgreSQL/RLS.
const assert = require('node:assert/strict');
function creditReadFixture(db, calls = []) {
  return { from(table) {
    assert.ok(['finance_credit_allocations','finance_credit_invoices','finance_credit_installments','finance_credit_purchases','finance_credit_recurring_rules'].includes(table));
    const filters = [], orders = []; let selection, start = 0, end = 50;
    const alias = table === 'finance_credit_allocations' ? 'a' : table === 'finance_credit_installments' ? 'i' : table === 'finance_credit_purchases' ? 'p' : table === 'finance_credit_recurring_rules' ? 'r' : 'v';
    const fields = table === 'finance_credit_allocations' ? { 'installment.invoice_id': 'i.invoice_id', id: 'a.id' } : table === 'finance_credit_installments'
      ? { invoice_id:'i.invoice_id',card_id:'i.card_id','purchase.owner_user_id':'p.owner_user_id','purchase.card.room_id':'c.room_id',competence_date:'i.competence_date',created_at:'i.created_at',id:'i.id' }
      : table === 'finance_credit_purchases'
      ? { owner_user_id:'p.owner_user_id','card.room_id':'c.room_id',purchase_date:'p.purchase_date',id:'p.id' }
      : table === 'finance_credit_recurring_rules' ? { card_id:'r.card_id',owner_user_id:'r.owner_user_id',is_active:'r.is_active',id:'r.id' }
      : { card_id:'v.card_id',owner_user_id:'v.owner_user_id',closes_on:'v.closes_on',due_on:'v.due_on' };
    const query = {
      select(value){selection=value;return query;},
      eq(field,value){filters.push([field,'=',value]);return query;},
      gte(field,value){filters.push([field,'>=',value]);return query;},
      lt(field,value){filters.push([field,'<',value]);return query;},
      order(field,options={ascending:true}){orders.push([field,options.ascending?'asc':'desc']);return query;},
      range(first,last){start=first;end=last;return query;},
      maybeSingle(){return execute(true);},
      then(resolve,reject){return execute(false).then(resolve,reject);},
    };
    async function execute(single) {
      calls.push({table,selection,filters,start,end});
      try {
        const values = filters.map(([, , value])=>value);
        const where = filters.map(([field,op], index)=>{assert.ok(fields[field],field);return `${fields[field]} ${op} $${index+1}`;}).join(' and ');
        let projection='v.id',joins='';
        if(table==='finance_credit_allocations') {
          assert.equal(selection,'id,kind,amount_cents,installment:finance_credit_installments!inner(invoice_id)');
          projection='a.id,a.kind,a.amount_cents'; joins=' join public.finance_credit_installments i on i.id=a.installment_id';
        } else if(table==='finance_credit_installments') {
          assert.ok(selection.includes('finance_credit_installments_purchase_id_card_id_fkey!inner'));
          projection='i.id,i.card_id,i.amount_cents,i.installment_number,i.competence_date,row_to_json(p) as purchase';
          joins=' join public.finance_credit_purchases p on p.id=i.purchase_id and p.card_id=i.card_id';
          if(selection.includes('purchase:')&&selection.includes('card:')) joins+=' join public.finance_credit_cards c on c.id=p.card_id and c.owner_user_id=p.owner_user_id';
        } else if(table==='finance_credit_purchases') {
          assert.ok(selection.includes('finance_credit_purchases_card_id_owner_user_id_fkey!inner'));
          projection='p.*,json_build_object(\'room_id\',c.room_id) as card';
          joins=' join public.finance_credit_cards c on c.id=p.card_id and c.owner_user_id=p.owner_user_id';
        } else if(table==='finance_credit_recurring_rules') {
          projection='r.*';
        }
        const order = orders.length ? ' order by '+orders.map(([field,direction])=>`${fields[field]} ${direction}`).join(',') : '';
        values.push(end-start+1,start);
        const sql=`select ${projection} from public.${table} ${alias}${joins} where ${where}${order} limit $${values.length-1} offset $${values.length}`;
        const {rows}=await db.query(sql,values);
        return {data:single?(rows[0]??null):rows,error:null};
      } catch(error) {return {data:null,error};}
    }
    return query;
  }};
}
module.exports = { creditReadFixture };
