import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@linesfit/contracts'],
  // o selo do Next em desenvolvimento cobria o botão "Hoje" no celular
  devIndicators: false,
};
export default nextConfig;
