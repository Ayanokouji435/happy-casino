// Build-only removal of npm's retained OPTIONAL Prisma CLI peer. Generated
// client/engine (.prisma) and all runtime dependencies remain untouched.
const fs = require('node:fs');
function assertRemovableCliPath(target, resolved, platform, cwd) {
  const allowed = ['/app/node_modules/prisma', '/app/server/node_modules/prisma'];
  if (platform !== 'linux' || cwd !== '/app' || !allowed.includes(target) || resolved !== target) throw new Error('Refusing CLI cleanup outside verified container-only paths');
}
if (require.main === module) {
  for (const target of ['/app/node_modules/prisma', '/app/server/node_modules/prisma']) {
    if (!fs.existsSync(target)) continue;
    const resolved = fs.realpathSync(target);
    assertRemovableCliPath(target, resolved, process.platform, process.cwd());
    if (fs.lstatSync(target).isSymbolicLink()) throw new Error('Refusing CLI cleanup through symlink');
    fs.rmSync(target, { recursive: true, force: false });
  }
  for (const moduleName of ['prisma/build/index.js', '@nestjs/cli']) {
    let found = false;
    try { require.resolve(moduleName); found = true; } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
    if (found) throw new Error('Development CLI still present after production pruning');
  }
  console.log('Production runtime dependencies verified without Nest/Prisma CLI');
}
module.exports = { assertRemovableCliPath };
