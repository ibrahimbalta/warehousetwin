/** @type {import('next').NextConfig} */
const isStaticExport = process.env.NEXT_STATIC_EXPORT === '1';

const nextConfig = {
  reactStrictMode: true,
  output: isStaticExport
    ? 'export'
    : process.env.NEXT_STANDALONE === '1'
      ? 'standalone'
      : undefined,
  ...(isStaticExport ? { images: { unoptimized: true }, trailingSlash: true } : {}),
  experimental: {},
  ...(!isStaticExport
    ? {
        async rewrites() {
          return [
            {
              source: '/api/:path*',
              destination: 'http://127.0.0.1:8000/api/:path*',
            },
            {
              source: '/ws/:path*',
              destination: 'http://127.0.0.1:8000/ws/:path*',
            },
          ];
        },
      }
    : {}),
};

module.exports = nextConfig;
