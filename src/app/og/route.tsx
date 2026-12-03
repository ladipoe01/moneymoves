import { ImageResponse } from "@vercel/og";

/**
 * Dynamic per-story OG card: /og?score=72&grade=A&persona=The+Saver&year=2026
 * The static card is public/og.png; shared links point here with the
 * story's score so the preview carries the real numbers.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const score = searchParams.get("score") ?? "—";
  const grade = searchParams.get("grade") ?? "";
  const persona = searchParams.get("persona") ?? "Your year in banking";
  const year = searchParams.get("year") ?? "2026";
  const totalIn = searchParams.get("in");
  const totalOut = searchParams.get("out");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "linear-gradient(135deg, #0d9488 0%, #0e7490 45%, #6d28d9 100%)",
          color: "#fff",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 64,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 26, letterSpacing: 4, fontWeight: 700 }}>
            MONEYMOVES · {year}
          </span>
          <span style={{ fontSize: 22, letterSpacing: 2, opacity: 0.8 }}>YOUR YEAR IN BANKING</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 170, fontWeight: 900, lineHeight: 0.9 }}>
            {score}
            <span style={{ fontSize: 60 }}>/100</span>
          </div>
          <div style={{ display: "flex", fontSize: 56, fontWeight: 900, marginTop: 12 }}>{persona}</div>
          <div style={{ display: "flex", fontSize: 26, opacity: 0.9, marginTop: 8 }}>
            Bank Score{grade ? ` · Grade ${grade}` : ""}
            {totalIn && totalOut ? ` · ${totalIn} in, ${totalOut} out` : ""}
          </div>
        </div>
        <div style={{ fontSize: 22, letterSpacing: 2, opacity: 0.75 }}>
          MONEYMOVES-ECRU.VERCEL.APP · © 2026 MONEY MOVES
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
