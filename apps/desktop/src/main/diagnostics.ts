import { appendFile, readFile, rename, stat } from "node:fs/promises";
import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

// No exception messages, IPC arguments, file paths or input values in the log.
function category(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return message.match(/\bSQLITE_[A-Z_]+\b|\b(?:ENOSPC|EACCES|EPERM|ENOENT|EIO|EBUSY)\b/)?.[0]
    ?? (/belum merespons|timeout/i.test(message) ? "TIMEOUT"
      : /locked|sedang dipakai/i.test(message) ? "BUSY"
      : /printer|cetak/i.test(message) ? "PRINT"
      : error instanceof TypeError ? "TYPE" : "ERROR");
}

export function startDiagnostics(directory: string, version: string) {
  const file=join(directory,"bizni-diagnostics.log");
  const marker=join(directory,"bizni-running.flag");
  let queue=Promise.resolve(), failed=false, last="startup", pending=0;
  const active=new Set<string>();
  function record(event:string) {
    if (pending>=128) return;
    const line=new Date().toISOString()+" | "+version+" | "+event+"\n";
    pending++;
    queue=queue.then(async()=>{
      const size=await stat(file).then(s=>s.size,()=>0);
      if(size>=1024*1024) await rename(file,file+".previous");
      await appendFile(file,line,{mode:0o600});
    }).catch(()=>{failed=true;}).finally(()=>{pending--;});
  }
  function incident(event:string) {
    record(event+" | rssMB="+Math.round(process.memoryUsage.rss()/1048576)+" | last="+last+" | active="+([...active].join(",")||"-"));
  }
  if(existsSync(marker)) record("UNCLEAN_EXIT previous session");
  try {writeFileSync(marker,"running");} catch {failed=true;}
  record("START "+process.platform+" "+process.arch+" electron="+process.versions.electron);
  let beat=performance.now();
  const timer=setInterval(()=>{
    const now=performance.now(),gap=Math.round(now-beat);
    if(gap>4000) incident("MAIN_GAP ms="+gap);
    beat=now;
  },1000);
  timer.unref();
  process.on("uncaughtExceptionMonitor",error=>{
    try {writeFileSync(file,new Date().toISOString()+" | "+version+" | FATAL "+category(error)+" last="+last+"\n",{flag:"a"});} catch { /* preserve original crash */ }
  });
  return {
    incident,
    async observe<T>(channel:string, work:()=>Promise<T>) {
      const start=performance.now();
      last=channel;
      active.add(channel);
      if(/^(pos:checkout|pos:print|pos:get-catalog|database:|cash:|products:import)/.test(channel))record("BEGIN "+channel);
      let errorCode="";
      try {return await work();}
      catch(error){errorCode=category(error);throw error;}
      finally {
        active.delete(channel);
        const elapsed=Math.round(performance.now()-start);
        if(errorCode || elapsed>=2000 || /^pos:(checkout$|print)/.test(channel))
          record((errorCode || (elapsed>=2000?"SLOW":"OK"))+" "+channel+" ms="+elapsed);
      }
    },
    async snapshot(){
      await queue;
      if(failed) throw Error("Log tidak lengkap. Periksa izin folder dan ruang penyimpanan.");
      const previous=await readFile(file+".previous","utf8").catch(()=>"");
      return "Bizni Desktop | Waktu UTC (WIB = UTC + 7 jam) | ms = milidetik\n"+previous+await readFile(file,"utf8");
    },
    close(){
      clearInterval(timer);
      try {unlinkSync(marker);} catch { /* do not prevent exit */ }
    }
  };
}
