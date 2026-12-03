// Only the supervisor forks this entry, in its own POSIX process group.
const {spawnSync}=require('node:child_process');
process.once('disconnect',()=>{
 if(process.platform==='win32')spawnSync('taskkill.exe',['/PID',String(process.pid),'/T','/F'],{stdio:'ignore'});
 else try{process.kill(-process.pid,'SIGKILL');}catch{}
 process.exit(1);
});
process.channel?.unref();
// Only natural event-loop quiescence attests that no referenced app child/watch
// handle remains; a forced child death must never unlock its possible orphans.
process.once('beforeExit',()=>process.send?.({type:'legacy-quiescent'}));
const cli=require.resolve('@nestjs/cli/bin/nest.js');
process.argv.splice(1,1,cli,'start');
require(cli);
