'use client';
export default function Logout() {
  return (
    <button type="button" className="link" onClick={async () => { await fetch('/api/admin/login', { method: 'DELETE' }); window.location.href = '/admin/login'; }}>
      ออกจากระบบ
    </button>
  );
}
