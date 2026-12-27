import '@fontsource-variable/anuphan/wght.css';
import './globals.css';
import './theme-emerald.css';
import './theme-pro.css';

export const metadata = {
  title: 'แบบทดสอบพนักงาน',
  description: 'แจ้งเตือนและสอบวัดผลพนักงานตามอายุงาน',
};

export const viewport = { width: 'device-width', initialScale: 1, themeColor: "#123f2c" };

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
