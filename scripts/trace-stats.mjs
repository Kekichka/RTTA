// Aggregates docs/traces/*.jsonl per role and model: node scripts/trace-stats.mjs docs/traces/*.jsonl
// Unreported fields stay "не повідомлено" (never summed as 0).
import fs from "node:fs";
import path from "node:path";
const NR="не повідомлено";
for (const f of process.argv.slice(2)) {
  const T=fs.readFileSync(f,'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
  console.log('\n##',path.basename(f),'calls',T.length,'from',T[0]?.ts,'to',T.at(-1)?.ts);
  const groups={};
  for (const t of T){const k=t.role+' | '+t.model;(groups[k]??=[]).push(t);}
  const sum=(a,k)=>{if(a.some(t=>typeof t[k]!=='number'))return a.every(t=>typeof t[k]!=='number')?NR:`${a.filter(t=>typeof t[k]==='number').reduce((s,t)=>s+t[k],0)} (+${a.filter(t=>typeof t[k]!=='number').length} ${NR})`;return a.reduce((s,t)=>s+t[k],0);};
  for (const [k,a] of Object.entries(groups)){
    const st={};a.forEach(t=>st[t.status]=(st[t.status]||0)+1);
    const lat=a.map(t=>t.latencyMs).sort((x,y)=>x-y);
    console.log(k,'| calls',a.length,JSON.stringify(st),'| in',sum(a,'inputTokens'),'| out',sum(a,'outputTokens'),'| reasoning',sum(a,'reasoningTokens'),'| cached',sum(a,'cachedInputTokens'),'| cost',sum(a,'costUsd'),'| latency median',lat[Math.floor(lat.length/2)],'p95',lat[Math.min(lat.length-1,Math.ceil(lat.length*0.95)-1)],'total',lat.reduce((s,x)=>s+x,0));
  }
  const ops={};T.forEach(t=>ops[t.operation+'/'+t.status]=(ops[t.operation+'/'+t.status]||0)+1);console.log('ops',JSON.stringify(ops));
}
