// Crash-conservative startup exclusion, not an expiring/reaped lease.
// An extant/malformed/stale lock always refuses: never steal a live owner's
// output through PID reuse, timeout or a racy stale-file unlink.
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
function acquireOutputLease(file){
 if(!path.isAbsolute(file))throw new Error('Startup output lock must be absolute');
 let fd;try{fd=fs.openSync(file,'wx',0o600);}catch(error){if(error.code==='EEXIST')throw new Error('Another startup owns this build output (or a stale lock requires verified manual recovery); refusing before compilation');throw error;}
 const owner=JSON.stringify({pid:process.pid,nonce:randomUUID(),createdAt:new Date().toISOString(),title:process.title});
 try{fs.writeFileSync(fd,owner);fs.closeSync(fd);}catch(error){try{fs.closeSync(fd);}catch{}throw error;}
 return()=>{
  // Only the creator's exact regular file may be released. Forced termination
  // leaves it closed/fail-safe; no startup attempts automatic stale recovery.
  try{if(!fs.lstatSync(file).isSymbolicLink()&&fs.readFileSync(file,'utf8')===owner)fs.unlinkSync(file);}catch(error){if(error.code!=='ENOENT')console.error('Startup output lock release refused');}
 };
}
module.exports={acquireOutputLease};
