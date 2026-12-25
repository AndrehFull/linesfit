import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

/** Só na imagem de produção: o site repassa /v1 para a API e tudo fica no mesmo endereço. */
const api = process.env.API_INTERNAL_URL;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@linesfit/contracts'],
  // o selo do Next em desenvolvimento cobria o botão "Hoje" no celular
  devIndicators: false,
  ...(api ? {
    output: 'standalone' as const,
    outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
    rewrites: async () => [{ source: '/v1/:path*', destination: `${api}/v1/:path*` }],
    // o coach pode levar mais de um minuto; o padrão do repasse é 30 s
    experimental: { proxyTimeout: 180_000 },
  } : {}),
};
export default nextConfig;
