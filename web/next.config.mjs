// LAUFWERK_DESKTOP=1 (desktop/server-bauen.mjs): self-contained server folder for the Mac app, beside the normal build
const desktop = !!process.env.LAUFWERK_DESKTOP;
/** @type {import('next').NextConfig} */
const nextConfig = {
  // the UI bundle is read from disk by app/route.ts
  outputFileTracingIncludes: { '/**': ['./lib/ui/**', './prompts/**'] },
  // never pack personal data or keys; sharp is only for image optimisation, which Laufwerk does not use
  outputFileTracingExcludes: { '/**': ['./data/**', './.env*', './test/**', './node_modules/sharp/**', './node_modules/@img/**', './node_modules/typescript/**'] },
  images: { unoptimized: true }, // unused; closes the address that converts pictures
  ...(desktop ? { output: 'standalone', distDir: '.next-desktop' } : {}),
};
export default nextConfig;
