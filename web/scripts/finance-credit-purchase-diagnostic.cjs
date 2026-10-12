// Explicit authenticated GET only. Do not put access tokens in arguments or report files.
async function main(){
 const [purchaseId,roomId,month]=process.argv.slice(2);
 if(!/^[0-9a-f-]{36}$/i.test(purchaseId??'')||!roomId||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month??''))throw new Error('Use: node web/scripts/finance-credit-purchase-diagnostic.cjs <purchase_id> <room_id> <YYYY-MM>');
 const base=process.env.FINANCE_API_URL,token=process.env.FINANCE_ACCESS_TOKEN;
 if(!base||!token)throw new Error('Defina FINANCE_API_URL e FINANCE_ACCESS_TOKEN no ambiente local. O token não será exibido.');
 const url=new URL(`finance/card-purchases/${purchaseId}/diagnostic`,base.endsWith('/')?base:base+'/');
 if(url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))throw new Error('Use HTTPS para a API.');
 const [year,index]=month.split('-').map(Number);
 url.search=new URLSearchParams({room_id:roomId,from:month+'-01',to:new Date(Date.UTC(year,index,1)).toISOString().slice(0,10)}).toString();
 const response=await fetch(url,{method:'GET',headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw new Error(`Diagnóstico não concluído (HTTP ${response.status}).`);
 console.log(JSON.stringify((await response.json()).data,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
