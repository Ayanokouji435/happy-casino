// Normal npm start: complete typecheck/fresh emit and side-effect-free library
// loading overlap. Application code runs ONLY after successful compiler exit.
const path = require('node:path');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const server = path.resolve(__dirname, '..');
function compileApplication(configFile = path.join(server, 'tsconfig.json')) {
  const ts = require('typescript');
  const formatHost = { getCanonicalFileName: value => value, getCurrentDirectory: () => server, getNewLine: () => '\n' };
  const fail = diagnostics => { throw new Error(ts.formatDiagnostics(diagnostics, formatHost)); };
  const config = ts.readConfigFile(configFile, ts.sys.readFile);
  if (config.error) fail([config.error]);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, path.dirname(configFile), undefined, configFile);
  if (parsed.errors.length) fail(parsed.errors);
  // Full original config, declarations and decorator metadata are retained.
  // Fresh program: no cached emit can preserve a modified/obsolete artifact.
  const program = ts.createProgram(parsed.fileNames, { ...parsed.options, incremental: false, noEmitOnError: true });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) fail(diagnostics);
  const fs = require('node:fs');
  const project = path.dirname(configFile), nestConfig = path.join(project, 'nest-cli.json');
  if (fs.existsSync(nestConfig) && JSON.parse(fs.readFileSync(nestConfig, 'utf8')).compilerOptions?.deleteOutDir) {
    // Match the existing Nest clean build, but ONLY its known local dist.
    // Never follow a symlink/junction or delete a computed/unverified target.
    const expected = path.resolve(project, 'dist'), output = path.resolve(parsed.options.outDir || '');
    const equal = (left, right) => process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
    if (!equal(output, expected) || !equal(fs.realpathSync(project), path.resolve(project))) throw new Error('Refusing nonlocal compiler output cleanup');
    if (fs.existsSync(output)) {
      if (fs.lstatSync(output).isSymbolicLink() || !equal(fs.realpathSync(output), expected)) throw new Error('Refusing linked compiler output cleanup');
      for (const entry of fs.readdirSync(output)) {
        const target = path.resolve(output, entry);
        if (!equal(path.dirname(target), output)) throw new Error('Refusing nonlocal output child cleanup');
        fs.rmSync(target, { recursive: true });
      }
    }
  }
  const emitted = program.emit();
  if (emitted.diagnostics.length) fail(emitted.diagnostics);
  if (emitted.emitSkipped) throw new Error('Checked application compilation did not emit; refusing stale output');
}
function createCompilerTask(createWorker = () => new Worker(__filename, { workerData: { mode: 'compile-application' } })) {
  const worker = createWorker();
  let completion, exited = false;
  const promise = new Promise((resolve, reject) => {
    worker.once('message', message => { completion = message; });
    worker.once('error', reject);
    worker.once('exit', code => {
      exited = true;
      if (code === 0 && completion?.ok === true) resolve();
      else reject(new Error(completion?.error || `Compiler worker exit ${code} without successful checked emit`));
    });
  });
  return { promise, cancel: async () => { if (!exited) await worker.terminate(); } };
}
function preloadRuntimeLibraries() {
  // Definitions only: no AppModule, ConfigModule.forRoot, Prisma instantiation,
  // database connection, server/listener or environment-policy shortcut.
  require('@nestjs/core');
  require('@nestjs/platform-express');
  require('exceljs');
}
async function startApplication({ createCompilerTask: factory = createCompilerTask, preload = preloadRuntimeLibraries, launch = () => require(path.join(server, 'dist/server/src/main.js')).application, signal } = {}) {
  process.setSourceMapsEnabled(true); // Match nest start's --enable-source-maps.
  if (signal?.aborted) throw new Error('Startup aborted before compiler');
  const task = factory();
  let cancellation;
  const stopCompiler = () => cancellation ||= (async () => { const drained = task.promise.catch(() => {}); await task.cancel(); await drained; })();
  const onAbort = () => { stopCompiler().catch(() => {}); };
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    preload();
    await task.promise;
    if (signal?.aborted) throw new Error('Startup aborted after compiler stopped');
    return await launch();
  } catch (error) {
    await stopCompiler();
    throw error;
  } finally { signal?.removeEventListener('abort', onAbort); }
}
module.exports = { compileApplication, createCompilerTask, startApplication };
if (!isMainThread && workerData?.mode === 'compile-application') {
  try { compileApplication(); parentPort.postMessage({ ok: true }); }
  catch (error) { parentPort.postMessage({ ok: false, error: error.message }); process.exitCode = 1; }
  parentPort.close();
} else if (require.main === module) {
  const flags = process.argv.slice(2), readOnlyHelp = flags.includes('--help') || flags.includes('-h');
  const acquire = () => require('./output-lease.cjs').acquireOutputLease(path.join(server, '.startup-output.lock'));
  if (readOnlyHelp) {
    const cli = require.resolve('@nestjs/cli/bin/nest.js');
    process.argv.splice(1, 1, cli, 'start');
    require(cli);
  } else if (flags.length) {
    require('./legacy-supervisor.cjs').runLegacy(flags, acquire);
  } else {
    let release;
    // Install signal ownership before creating the file/starting any compiler.
    const lifetime = require('./lifetime.cjs').createLifetime(() => release?.());
    release = acquire();
    process.once('exit', () => { if (!lifetime.stopping) release(); });
    lifetime.bind(startApplication({ signal: lifetime.signal }));
  }
}
