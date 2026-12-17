export default function Loading() {
  return (
    <div className="ld" aria-busy="true" aria-label="กำลังโหลด">
      <div className="ld-bar" />
      <div className="ld-h" />
      <div className="ld-row"><div className="ld-card" /><div className="ld-card" /><div className="ld-card" /></div>
      <div className="ld-block" />
    </div>
  );
}
