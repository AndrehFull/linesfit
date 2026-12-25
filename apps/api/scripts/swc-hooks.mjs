/**
 * Hooks de módulo do Node (ESM) que transpilam TypeScript com SWC em tempo de carga.
 *
 * Por quê: os pacotes do workspace (@linesfit/contracts, @linesfit/database, @linesfit/engine)
 * exportam TypeScript fonte. O Nest precisa de `emitDecoratorMetadata` para a injeção de
 * dependências — algo que esbuild/tsx/type-stripping do Node não emitem. O SWC emite.
 *
 * - resolve: permite `import './x.js'` apontar para `./x.ts` (convenção NodeNext).
 * - load: transpila qualquer .ts/.mts fora de node_modules com decorators legados + metadata.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { transform } from '@swc/core';

const TS_EXT = /\.(?:ts|mts)$/;

export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('file:');
    if (relative && error?.code === 'ERR_MODULE_NOT_FOUND' && specifier.endsWith('.js')) {
      return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
    }
    throw error;
  }
}

export async function load(url, context, nextLoad) {
  if (!url.startsWith('file:') || !TS_EXT.test(url) || url.includes('/node_modules/')) {
    return nextLoad(url, context);
  }
  const filename = fileURLToPath(url);
  const source = await readFile(filename, 'utf8');
  const { code } = await transform(source, {
    filename,
    sourceMaps: 'inline',
    swcrc: false,
    configFile: false,
    module: { type: 'es6' },
    jsc: {
      target: 'es2022',
      keepClassNames: true,
      parser: { syntax: 'typescript', decorators: true },
      transform: { legacyDecorator: true, decoratorMetadata: true, useDefineForClassFields: false },
    },
  });
  return { format: 'module', source: code, shortCircuit: true };
}
