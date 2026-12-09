/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['three'],
  experimental: { serverComponentsExternalPackages: ['pg'] },
};
export default nextConfig;
