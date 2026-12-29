'use client';
import ErrorScreen from '@/components/ErrorScreen';
export default function RootError(props) { return <main style={{ minHeight: '80vh', display: 'grid', placeItems: 'center', padding: 16 }}><ErrorScreen {...props} /></main>; }
