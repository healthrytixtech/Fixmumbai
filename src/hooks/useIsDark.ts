'use client';

import { useEffect, useState } from 'react';

/**
 * Tracks the active theme by watching the `dark` class on <html>.
 *
 * Most of the UI themes itself through CSS custom properties and never needs
 * this. It exists for the cases CSS cannot reach — chiefly Leaflet basemap
 * tile URLs, which are raster images chosen in JavaScript.
 *
 * Returns false on the server and on first render so markup is stable during
 * hydration; the effect corrects it immediately after mount.
 */
export function useIsDark(): boolean {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const read = () => setIsDark(root.classList.contains('dark'));
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}
