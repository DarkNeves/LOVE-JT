// Bounded authenticated model transport for real Finance controllers in offline UI tests.
const assert=require('node:assert/strict');
function payerWriteFixture(db,base){return{...base,from(table){
 if(table!=='finance_transactions')return base.from(table);
 let input,kind;const filters=[];
 const columns=new Set(['type','scope','title','category_id','amount_cents','currency','occurred_at','notes','room_id','payer_user_id','payment_method']);
 const query={insert(value){input=value;kind='insert';return query;},update(value){input=value;kind='update';return query;},
  select(){return query;},eq(field,value){assert.ok(['id','owner_user_id'].includes(field));filters.push([field,value]);return query;},
  single(){return execute();},maybeSingle(){return execute();}};
 async function execute(){try{
  const keys=Object.keys(input).filter(k=>input[k]!==undefined);assert.ok(keys.every(k=>columns.has(k)));
  const values=keys.map(k=>input[k]);
  let sql=kind==='insert'?`insert into public.finance_transactions(${keys.join(',')}) values(${keys.map((_,i)=>`$${i+1}`).join(',')})`
   :`update public.finance_transactions set ${keys.map((k,i)=>`${k}=$${i+1}`).join(',')} where ${filters.map(([field,value])=>{values.push(value);return `${field}=$${values.length}`;}).join(' and ')}`;
  // PostgreSQL JSON preserves DATE as YYYY-MM-DD, matching real PostgREST responses.
  const rows=(await db.query(sql+' returning to_jsonb(finance_transactions) as data',values)).rows;return{data:rows[0]?.data??null,error:null};
 }catch(error){return{data:null,error};}}
 return query;
}};}
module.exports={payerWriteFixture};
