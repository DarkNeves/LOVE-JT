const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {setup,self,partner,outsider,denied}=require('./finance-credit-check-helpers.cjs');
const migrations=path.resolve(__dirname,'../../backend/supabase/migrations');
const read=name=>fs.readFileSync(path.join(migrations,name),'utf8');
async function checkApiProtection(){
 const esbuild=require('esbuild'),cache=path.resolve(__dirname,'../node_modules/.cache/creation-ux');fs.mkdirSync(cache,{recursive:true});
 const target=path.join(cache,'goal-api-check.cjs');
 await esbuild.build({stdin:{contents:`import * as service from ${JSON.stringify(path.resolve(__dirname,'../../backend/src/services/calendarService.ts').replaceAll('\\','/'))};module.exports=service;`,resolveDir:__dirname},outfile:target,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'local-api-fixture',setup(build){
  build.onResolve({filter:/\/models\/(calendarModel|roomModel)$/},args=>({path:args.path.endsWith('calendarModel')?'calendar':'room',namespace:'fixture'}));
  build.onResolve({filter:/\.\/availabilityInvalidation$/},()=>({path:'invalidation',namespace:'fixture'}));
  build.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='calendar'?`module.exports={getEvent:async()=>global.__goalEventFixture.event,updateEvent:async()=>{global.__goalEventFixture.writes++;return global.__goalEventFixture.event;},deleteEvent:async()=>{global.__goalEventFixture.writes++;return{id:'event'};}};`:args.path==='room'?`module.exports={getRoomById:async()=>({user_1:'${self}',user_2:'${partner}'})};`:'module.exports={publishAvailabilityInvalidation:()=>{}};',loader:'js'}));
 }}]});
 const service=require(target),input={event_id:'event',room_id:'ROOM',requester_user_id:self};global.__goalEventFixture={event:{monthly_goal_id:'goal',scope:'couple',start_time:'2026-10-12T04:00:00Z',end_time:null},writes:0};
 try{await assert.rejects(()=>service.updateEvent({...input,updates:{title:'Changed'}}),/not authorized/);await assert.rejects(()=>service.deleteEvent(input),/not authorized/);assert.equal(global.__goalEventFixture.writes,0);
 global.__goalEventFixture.event={...global.__goalEventFixture.event,monthly_goal_id:null};await service.updateEvent({...input,updates:{title:'Manual'}});await service.deleteEvent(input);assert.equal(global.__goalEventFixture.writes,2);
 await assert.rejects(()=>service.deleteEvent({...input,requester_user_id:outsider}),/not a member/);assert.equal(global.__goalEventFixture.writes,2);
 }finally{delete global.__goalEventFixture;}
}
async function main(){const {db,identity,scalar}=await setup();try{
 await db.exec(`create publication supabase_realtime;
 alter table public.users add column timezone text default 'America/Manaus';
 create table public.events(id uuid primary key default gen_random_uuid(),room_id text references public.room(room_id),user_1 text,user_2 text,title text,start_time timestamptz,start_timezone text,end_time timestamptz,end_timezone text);
 alter table public.events enable row level security;grant select,insert,delete on public.events to authenticated;
 create table public.cloudinary_media_assets(id uuid primary key,room_id text,uploaded_by_user_id text,resource_type text,status text,owner_record_id uuid,secure_url text,cloudinary_public_id text,owner_type text,attached_at timestamptz);`);
 const goals=read('202609090001_dark_surfaces_note_push_monthly_goals.sql');
 await db.exec(goals.slice(goals.indexOf('create table if not exists public.couple_monthly_goals')));
 await db.exec(read('202609090002_monthly_goal_spinner_delete.sql'));
 await db.exec("alter table public.couple_monthly_goal_photos add column media_asset_id uuid references public.cloudinary_media_assets(id);");
 const secure=read('202609190001_secure_cloudinary_media_assets.sql');const start=secure.indexOf('create or replace function public.complete_current_monthly_goal(');
 await db.exec(secure.slice(start,secure.indexOf('revoke all on function public.complete_current_monthly_goal',start)));
 await db.exec(read('202609230001_agenda_event_domain.sql'));
 await db.exec('grant select on public.room to authenticated;');
 await db.exec("create or replace function public.couple_current_month(p_room_id text) returns date language sql stable as $$ select date '2026-10-01'; $$;");
 const legacy=crypto.randomUUID();await db.query("insert into public.couple_monthly_goals(id,room_id,goal_month,options,chosen_option,created_by,spun_by,spun_at,completion_date,completed_by,completed_at) values($1,'ROOM','2026-09-01','[]','Antiga',$2,$2,now(),'2026-09-12',$2,now())",[legacy,self]);
 const before=await scalar('select to_jsonb(g) value from public.couple_monthly_goals g where id=$1',[legacy]);
 await db.exec(read('202610120008_monthly_goal_agenda_completion.sql'));
 assert.deepEqual(await scalar('select to_jsonb(g) value from public.couple_monthly_goals g where id=$1',[legacy]),before);
 assert.equal(await scalar('select count(*)::int value from public.events where monthly_goal_id=$1',[legacy]),1);
 await identity(self);await scalar("select to_jsonb(public.set_current_monthly_goal_options('ROOM','[\"Ir na praça\",\"Passear\"]')) value");const goal=await scalar("select to_jsonb(public.spin_current_monthly_goal('ROOM')) value");
 assert.equal(await scalar('select count(*)::int value from public.events where monthly_goal_id=$1',[goal.id]),0,'Pending goal has no event');
 const asset=crypto.randomUUID();await db.exec('reset role');await db.query("insert into public.cloudinary_media_assets(id,room_id,uploaded_by_user_id,resource_type,status,secure_url) values($1,'ROOM',$2,'image','ready','https://example.test/photo.jpg')",[asset,self]);await identity(self);
 const complete=()=>scalar('select to_jsonb(public.complete_current_monthly_goal($1,$2,$3,$4)) value',['ROOM','2026-10-12',null,JSON.stringify([{media_asset_id:asset}])]);
 await db.exec('reset role');await db.exec("alter table public.events add constraint fixture_fail_completion check(monthly_goal_id is null or title = 'force rollback') not valid;");await identity(self);
 await denied(complete,'23514');assert.equal(await scalar('select completed_at value from public.couple_monthly_goals where id=$1',[goal.id]),null);
 assert.equal(await scalar('select count(*)::int value from public.couple_monthly_goal_photos where goal_id=$1',[goal.id]),0);
 await db.exec('reset role');assert.equal(await scalar('select owner_record_id value from public.cloudinary_media_assets where id=$1',[asset]),null);await db.exec('alter table public.events drop constraint fixture_fail_completion');await identity(self);
 const result=await complete();await complete();await complete();assert.ok(result.completed_at);
 const event=await scalar('select to_jsonb(e) value from public.events e where monthly_goal_id=$1',[goal.id]);
 assert.equal(event.title,`Meta concluída: ${goal.chosen_option}`);assert.equal(event.status,'completed');assert.equal(event.all_day,true);assert.equal(new Date(event.start_time).toISOString(),'2026-10-12T04:00:00.000Z');assert.equal(new Date(event.end_time).toISOString(),'2026-10-13T04:00:00.000Z');assert.equal(event.start_timezone,'America/Manaus');assert.equal(event.scope,'couple');
 assert.equal(await scalar('select count(*)::int value from public.events where monthly_goal_id=$1',[goal.id]),1,'RPC retries and reprocessing keep one event');
 const manual=await scalar("insert into public.events(room_id,user_1,user_2,title,start_time,start_timezone,end_time,end_timezone) values('ROOM',$1,$2,'Evento manual','2026-10-12 04:00Z','America/Manaus','2026-10-13 04:00Z','America/Manaus') returning id value",[self,partner]);
 await denied(()=>db.query('update public.events set title=$1 where id=$2',['Forged',event.id]),'42501');await denied(()=>db.query('delete from public.events where id=$1',[event.id]),'42501');
 await denied(()=>db.query("insert into public.events(room_id,user_1,user_2,title,start_time,start_timezone,monthly_goal_id) values('ROOM',$1,$2,'Forged',now(),'UTC',$3)",[self,partner,goal.id]),'42501');
 await db.exec('reset role');await db.query('update public.couple_monthly_goals set completed_at=null,completed_by=null,completion_date=null where id=$1',[goal.id]);await identity(self);
 assert.equal(await scalar('select count(*)::int value from public.events where monthly_goal_id=$1',[goal.id]),0);assert.equal(await scalar('select count(*)::int value from public.events where id=$1',[manual]),1);
 await checkApiProtection();
 await db.exec('reset role');await db.query("update public.couple_monthly_goals set completed_at=now(),completed_by=$1,completion_date='2026-10-13' where id=$2",[self,goal.id]);await identity(self);
 assert.equal(await scalar("select to_char(start_time at time zone start_timezone,'YYYY-MM-DD') value from public.events where monthly_goal_id=$1",[goal.id]),'2026-10-13');
 await identity(partner);assert.equal(await scalar('select count(*)::int value from public.events where monthly_goal_id=$1',[goal.id]),1);
 await identity(outsider);assert.equal(await scalar('select count(*)::int value from public.events where monthly_goal_id=$1',[goal.id]),0);await denied(()=>scalar("select public.complete_current_monthly_goal('ROOM','2026-10-12',null,$1) value",[JSON.stringify([{media_asset_id:asset}])]),'42501');
 await identity(self);await scalar('select public.delete_monthly_goal($1) value',[goal.id]);
 assert.equal(await scalar('select count(*)::int value from public.events where monthly_goal_id=$1',[goal.id]),0);assert.equal(await scalar('select count(*)::int value from public.events where id=$1',[manual]),1);
 console.log('PASS: migration008/backfill unchanged goal fields; actual completion RPC atomic event/civil date/end/room/type; pending none, retries one, guarded links/read-only automatic events, partner/outsider RLS, reversal removes only linked event, recompletion changes day, deletion leaves manual events.');
}finally{await db.close();}}
main().catch(e=>{console.error(e.code,e.message,e.stack?.split('\n').slice(0,3).join('\n'));process.exitCode=1;});
