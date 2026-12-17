import '@fontsource-variable/noto-sans-thai/wght.css';
import './globals.css';

export const metadata = {
  title: 'แบบทดสอบพนักงาน',
  description: 'แจ้งเตือนและสอบวัดผลพนักงานตามอายุงาน',
};

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0a3d2e' };

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
