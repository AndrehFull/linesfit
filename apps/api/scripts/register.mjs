// Uso: node --enable-source-maps --import ./scripts/register.mjs src/main.ts
import { register } from 'node:module';

register('./swc-hooks.mjs', import.meta.url);
