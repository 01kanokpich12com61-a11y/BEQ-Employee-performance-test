import '@fontsource/anuphan/600.css';
import '@fontsource/anuphan/700.css';
import '@fontsource/ibm-plex-sans-thai-looped/400.css';
import '@fontsource/ibm-plex-sans-thai-looped/600.css';
import './globals.css';

export const metadata = {
  title: 'ระบบแบบทดสอบพนักงานใหม่ | HR',
  description: 'แจ้งเตือนและสอบวัดผลพนักงานตามอายุงาน',
};

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#1d1a5c' };

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
