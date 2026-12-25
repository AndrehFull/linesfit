import type { NextConfig } from 'next';

const nextConfig: NextConfig = { reactStrictMode: true, transpilePackages: ['@linesfit/contracts'] };
export default nextConfig;
