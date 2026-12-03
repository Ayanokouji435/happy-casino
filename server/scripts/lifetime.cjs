function createLifetime(release,{events=process,terminate=signal=>{if(process.platform==='win32')process.exit(signal==='SIGINT'?130:143);else process.kill(process.pid,signal);},onError=error=>{console.error(error.message);process.exitCode=1;}}={}){
 const controller=new AbortController();let runtime=Promise.resolve(),stopping;
 const handlers={};
 function stop(signal){
  if(stopping)return;
  controller.abort();
  stopping=(async()=>{
   let safe=false;
   try{const app=await runtime.catch(()=>undefined);if(app?.close)await app.close();safe=true;}
   catch(error){onError(error);}
   // startApplication settles ONLY after joining its compiler, including abort.
   // A running Nest application must close before another compiler may enter.
   if(safe)release();
   for(const [name,handler]of Object.entries(handlers))events.removeListener(name,handler);
   terminate(signal);
  })();
 }
 for(const signal of ['SIGINT','SIGTERM']){handlers[signal]=()=>stop(signal);events.on(signal,handlers[signal]);}
 return{signal:controller.signal,get stopping(){return stopping;},bind(value){runtime=Promise.resolve(value);runtime.catch(error=>{if(!stopping)onError(error);});}};
}
module.exports={createLifetime};
