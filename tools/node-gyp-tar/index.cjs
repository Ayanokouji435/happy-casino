const { Duplex } = require('node:stream');
const tar = require('tar-upstream');

// node-gyp still pipes the download into tar 7's writable extractor.
function extract(options, files) {
  if (options.file || options.input) return tar.extract(options, files);

  return Duplex.from(async source => {
    const iterator = source[Symbol.asyncIterator]();
    // tar can reach the end of the archive before the download has ended.
    const input = { [Symbol.asyncIterator]: () => ({ next: () => iterator.next() }) };
    await tar.extract({ ...options, input }, files);
    // Drain the rest so node-gyp hashes the full download before validation.
    for await (const _chunk of input) {}
  });
}

module.exports = { extract };
