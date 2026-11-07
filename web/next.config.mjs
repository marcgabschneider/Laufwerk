/** @type {import('next').NextConfig} */
const nextConfig = {
  // the UI bundle is read from disk by app/route.ts
  outputFileTracingIncludes: { '/**': ['./lib/ui/**', './prompts/**'] },
};
export default nextConfig;
