// Transpiles src/app/core/note-crypto.ts and runs its tests in Node's WebCrypto (same API as browsers).
const ts = require('typescript');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/app/core/note-crypto.ts'), 'utf8');
const out = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
fs.writeFileSync(path.join(__dirname, '.note-crypto.cjs'), out);
require('./note-crypto.test.cjs');
