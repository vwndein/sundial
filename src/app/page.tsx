import MajorPicker from "./MajorPicker";

export default function Home() {
  return (
    <main className="shell">
      <section style={{ maxWidth: 720, margin: "32px 0 28px" }}>
        <h1>Which courses, which term, until you graduate.</h1>
        <p className="muted" style={{ fontSize: 17 }}>
          Pick your major and catalog year, tick the courses you have done, and Sundial lays out every term until
          graduation: prerequisites in order, each course in a term it is usually offered, with the reason it is there.
          Then try what-ifs: a heavier term, a summer, a retake.
        </p>
      </section>
      <MajorPicker />
    </main>
  );
}
