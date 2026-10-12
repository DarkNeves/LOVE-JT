const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const root=path.resolve(__dirname,'..');
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date,Intl,require(name){assert.ok(name in deps,name);return deps[name];}});return exports;}
const dates=load('src/utils/date.ts'),calendar=load('src/features/finance/financeCalendar.ts',{'../../utils/date':dates});
for(const timezone of ['America/Manaus','America/Los_Angeles','Pacific/Kiritimati']){
 process.env.TZ=timezone;
 for(const [month,count]of [['2026-10-01',31],['2026-11-01',30],['2026-02-01',28],['2028-02-01',29],['2100-02-01',28],['2000-02-01',29]]){
  const days=calendar.financeCalendarDays(month);assert.equal(days.length,42);assert.equal(days.filter(d=>d.inMonth).length,count);
  assert.equal(days.find(d=>d.inMonth).value,month);assert.equal(days.filter(d=>d.inMonth).at(-1).day,count);
  assert.equal(new Date(days[0].value+'T12:00:00').getDay(),0);assert.ok(days.every(d=>dates.parseDateOnly(d.value)));
 }
}
assert.equal(calendar.financeCalendarDays('2026-02-30').length,0);
assert.equal(calendar.financeCalendarDays('1000-01-01').filter(day=>day.inMonth).length,31);
assert.equal(calendar.financeCalendarDays('9999-12-01').filter(day=>day.inMonth).length,31);
console.log('PASS: fixed 6-week calendars, adjacent days, 28/29/30/31, century leap rules and unchanged date-only values in three timezones.');
