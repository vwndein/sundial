// The Google profile photo, or the first letter of the name when there is none (or it fails to load).
"use client";
import { useState } from "react";

export default function Avatar({ name, image, size = 32 }: { name?: string | null; image?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const letter = (name ?? "?").trim().charAt(0).toUpperCase() || "?";
  const style = { width: size, height: size, fontSize: size * 0.45 };
  return image && !broken ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image} alt="" className="avatar" style={style} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
  ) : (
    <span className="avatar avatar-letter" style={style} aria-hidden>{letter}</span>
  );
}
