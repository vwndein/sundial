// Terms of use, linked from Google's consent screen and the footer.
export const metadata = { title: "Terms · Sundial" };

export default function Terms() {
  return (
    <main className="shell prose">
      <h1>Terms of use</h1>
      <p className="muted small-text">Last updated December 15, 2026</p>
      <p>
        Sundial is a free, unofficial planning tool for Arizona State University students. It is not affiliated with or
        endorsed by ASU.
      </p>
      <ul>
        <li>
          Plans are estimates built from ASU’s public catalog, class schedules and checksheets, which change. Sundial can be
          wrong. Your DARS audit and your academic advisor are the official sources; confirm every plan with them.
        </li>
        <li>Sundial is provided as is, without warranty, and may change or stop at any time.</li>
        <li>Use it for your own planning. Do not try to break it, overload it, or access other people’s data.</li>
      </ul>
      <p>
        Questions: <a href="mailto:vpham128@asu.edu">vpham128@asu.edu</a>
      </p>
    </main>
  );
}
