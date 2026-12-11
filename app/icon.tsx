import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export function AppIcon({ px }: { px: number }) {
  const s = px / 512;
  return (
    <div style={{ width: px, height: px, background: "#4f46e5", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          width: 300 * s,
          height: 280 * s,
          background: "white",
          borderRadius: 40 * s,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div style={{ height: 70 * s, background: "#c7d2fe", display: "flex" }} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: 30 * s, gap: 18 * s }}>
          <div style={{ height: 26 * s, width: "80%", background: "#4f46e5", borderRadius: 8 * s, display: "flex" }} />
          <div style={{ height: 26 * s, width: "60%", background: "#a5b4fc", borderRadius: 8 * s, display: "flex" }} />
          <div style={{ height: 26 * s, width: "70%", background: "#4f46e5", borderRadius: 8 * s, display: "flex" }} />
        </div>
      </div>
    </div>
  );
}

export default function Icon() {
  return new ImageResponse(<AppIcon px={512} />, size);
}
