// Offline PostgREST adapter. SQL executes as authenticated with the real migration/RLS.
const assert = require('node:assert/strict');
const {load} = require('./finance-credit-check-helpers.cjs');
function checklistFixture(db) {
  return {from(table) {
    assert.equal(table,'finance_expense_checklist');
    let op='select',fields={},columns='*',single=false,limit=null,offset=0;
    const conditions=[],orders=[];
    const chain={
      select(value){columns=value;return chain;},
      insert(value){op='insert';fields=value;return chain;},
      update(value){op='update';fields=value;return chain;},
      delete(){op='delete';return chain;},
      eq(key,value){assert.ok(['id','owner_user_id','competence_month'].includes(key));conditions.push([key,value]);return chain;},
      order(key,{ascending}){assert.ok(['created_at','id'].includes(key));orders.push(`${key} ${ascending?'asc':'desc'}`);return chain;},
      range(from,to){offset=from;limit=to-from+1;return chain;},
      single(){single=true;return chain;},maybeSingle(){single=true;return chain;},
      async then(resolve,reject){
        try {
          assert.match(columns,/^[a-z_,*]+$/);
          const values=[],param=value=>{values.push(value);return `$${values.length}`;};
          const keys=Object.keys(fields);assert.ok(keys.every(k=>['id','title','amount_cents','status','competence_month'].includes(k)));
          let sql=op==='insert'?`insert into public.${table}(${keys.join(',')}) values(${keys.map(k=>param(fields[k])).join(',')})`
            :op==='update'?`update public.${table} set ${keys.map(k=>`${k}=${param(fields[k])}`).join(',')}`
            :op==='delete'?`delete from public.${table}`:`select ${columns} from public.${table}`;
          if(conditions.length)sql+=` where ${conditions.map(([key,value])=>`${key}=${param(value)}`).join(' and ')}`;
          if(op==='select'){
            if(orders.length)sql+=` order by ${orders.join(',')}`;
            if(limit!==null)sql+=` limit ${limit} offset ${offset}`;
          }else sql+=` returning ${columns}`;
          const rows=(await db.query(sql,values)).rows.map(row=>({...row,amount_cents:Number(row.amount_cents),
            ...(row.competence_month instanceof Date?{competence_month:row.competence_month.toISOString().slice(0,10)}:{}),
            ...(row.created_at instanceof Date?{created_at:row.created_at.toISOString()}:{}),
            ...(row.updated_at instanceof Date?{updated_at:row.updated_at.toISOString()}:{}),
            ...(row.completed_at instanceof Date?{completed_at:row.completed_at.toISOString()}:{}),}));
          resolve({data:single?(rows[0]??null):rows,error:null});
        }catch(error){resolve({data:null,error});}
      }
    };return chain;
  }};
}
function checklistLayers(db) {
  const domain=load('domain/finance.ts');
  const model=load('models/financeExpenseChecklistModel.ts',{'../../utils/supabase':{default:checklistFixture(db)},'../domain/finance':domain});
  const service=load('services/financeExpenseChecklistService.ts',{'../domain/finance':domain,'../models/financeExpenseChecklistModel':model});
  const controllers=load('controllers/financeExpenseChecklistController.ts',{'../domain/finance':domain,'../services/financeExpenseChecklistService':service});
  return {domain,model,service,controllers};
}
module.exports={checklistFixture,checklistLayers};
