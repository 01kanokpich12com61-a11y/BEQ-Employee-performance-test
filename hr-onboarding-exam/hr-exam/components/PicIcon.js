/** Picture icon for "add / change picture" buttons: a frame with a hill and sun, and a small plus badge. */
export default function PicIcon({ size = 18, plus = true }) {
  return (
    <svg className="pic-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4.5" width="15" height="13" rx="2.6" />
      <circle cx="8.2" cy="9.3" r="1.6" />
      <path d="M3.6 15.6l4.1-3.9 3 2.7 2.4-2.2 4.4 4" />
      {plus && <><circle cx="18.6" cy="17.8" r="4.4" fill="currentColor" stroke="none" /><path d="M18.6 15.6v4.4M16.4 17.8h4.4" stroke="#fff" strokeWidth="1.7" /></>}
    </svg>
  );
}
