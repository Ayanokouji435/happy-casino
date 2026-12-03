const path=require('node:path'),{fork,spawnSync}=require('node:child_process');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function runLegacy(flags,acquire){
 let child,requested,release,quiescent=false;
 const handlers={};
 function terminateTree(signal){
  if(!child)return;
  if(process.platform==='win32'){
   if(child.exitCode===null&&child.signalCode===null){const killed=spawnSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});if(killed.status!==0)throw new Error('Owned legacy tree termination unconfirmed; output lock retained');}
  }else try{process.kill(-child.pid,signal);}catch(error){if(error.code!=='ESRCH')throw error;}
 }
 function groupAlive(){try{process.kill(-child.pid,0);return true;}catch(error){if(error.code==='ESRCH')return false;throw error;}}
 for(const signal of ['SIGINT','SIGTERM']){handlers[signal]=()=>{requested ||= signal;terminateTree(signal);};process.on(signal,handlers[signal]);}
 try{
  release=acquire();
  child=fork(path.join(__dirname,'legacy-entry.cjs'),flags,{stdio:['inherit','inherit','inherit','ipc'],detached:process.platform!=='win32'});
  child.on('message',message=>{if(message?.type==='legacy-quiescent')quiescent=true;});
  const outcome=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}));});
  // An unexpected CLI-parent exit must not orphan its application descendants.
  terminateTree('SIGKILL');
  if(process.platform!=='win32'){
   let gone=false;for(let count=0;count<250;count++){if(!groupAlive()){gone=true;break;}await pause(20);}
   if(!gone)throw new Error('Owned legacy process group still exists; output lock retained');
  }
  if(process.platform==='win32'&&!requested&&!quiescent)throw new Error('Legacy child did not attest quiescence; output lock retained for verified recovery');
  release();
  for(const [signal,handler]of Object.entries(handlers))process.removeListener(signal,handler);
  const signal=requested||outcome.signal;
  if(signal){if(process.platform==='win32')process.exit(signal==='SIGINT'?130:143);else process.kill(process.pid,signal);}else process.exitCode=outcome.code??1;
 }catch(error){
  terminateTree('SIGKILL');
  console.error(error.message);process.exitCode=1; // Uncertain cleanup stays locked.
  for(const [signal,handler]of Object.entries(handlers))process.removeListener(signal,handler);
 }
}
module.exports={runLegacy};
