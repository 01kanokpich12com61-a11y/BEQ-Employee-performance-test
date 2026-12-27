/** One short line of help; the details open on tap. Works in server and client pages. */
export default function Help({ lead, children }) {
  return (
    <details className="help">
      <summary><span className="help-i" aria-hidden="true">i</span><span className="help-lead">{lead}</span><span className="help-more">วิธีใช้</span></summary>
      <div className="help-body">{children}</div>
    </details>
  );
}
