'use client';
import ErrorScreen from '@/components/ErrorScreen';
import './globals.css';
import './theme-emerald.css';
import './theme-pro.css';
export default function GlobalError(props) {
  return (
    <html lang="th"><body><main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}><ErrorScreen {...props} /></main></body></html>
  );
}
