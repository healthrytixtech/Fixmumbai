'use client';

import dynamic from 'next/dynamic';

// Dynamic import with ssr:false inside a Client Component
// This prevents any SSR execution and avoids the useContext null error
const BrandParticleLayer = dynamic(
  () => import('./BrandParticleLayer'),
  { ssr: false, loading: () => null }
);

export default function ParticleShell() {
  return <BrandParticleLayer />;
}
