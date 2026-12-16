// Privacy policy, linked from Google's consent screen and the footer.
export const metadata = { title: "Privacy · Sundial" };

export default function Privacy() {
  return (
    <main className="shell prose">
      <h1>Privacy</h1>
      <p className="muted small-text">Last updated December 15, 2026</p>
      <p>
        Sundial is an unofficial degree planner for Arizona State University students, built and run by Van Den Pham as a
        personal project. It is not affiliated with ASU.
      </p>

      <h2>Without an account</h2>
      <p>
        The courses you enter and your settings stay in your browser (local storage). To build your roadmap, your browser
        sends them to Sundial’s server, which computes the plan and keeps nothing.
      </p>

      <h2>With an account</h2>
      <p>When you sign in with Google, Sundial stores:</p>
      <ul>
        <li>your name, email address and profile photo from Google, to show who is signed in;</li>
        <li>the roadmaps you save: courses, grades you chose to enter, settings, campus and catalog year.</li>
      </ul>
      <p>
        Sundial asks Google only for your basic profile (name, email, photo). It does not keep Google access tokens and
        never acts on your Google account. It does not read your ASU records; everything comes from what you enter.
      </p>

      <h2>What Sundial does not do</h2>
      <ul>
        <li>No ads, no tracking scripts, no selling or sharing of your data.</li>
        <li>Your courses are never sent to an AI model. The AI step only reads ASU’s public prerequisite text.</li>
      </ul>

      <h2>Where data is kept</h2>
      <p>
        The site runs on Vercel and the database on Neon (Postgres, United States). Both are service providers that host
        the data for Sundial.
      </p>

      <h2>Deleting your data</h2>
      <p>
        On your profile you can delete any saved roadmap or your whole account; deletion is immediate and removes your
        roadmaps and sign-in records. Browser copies are cleared from the device you use.
      </p>

      <h2>Contact</h2>
      <p>
        Questions: <a href="mailto:vpham128@asu.edu">vpham128@asu.edu</a>
      </p>
    </main>
  );
}
