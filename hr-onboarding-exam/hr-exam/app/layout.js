import '@fontsource/line-seed-sans-th/400.css';
import '@fontsource/line-seed-sans-th/700.css';
import '@fontsource/line-seed-sans-th/800.css';
import './globals.css';

export const metadata = {
  title: 'แบบทดสอบพนักงาน',
  description: 'แจ้งเตือนและสอบวัดผลพนักงานตามอายุงาน',
};

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b5e40' };

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
