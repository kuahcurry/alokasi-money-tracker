import { useEffect, useState, type CSSProperties } from "react";

interface CelebrationBurstProps {
  burstKey: number;
}

const SPARKS = [
  { tx: "-86px", ty: "-115px", rot: "-35deg", color: "#10B981", size: 8 },
  { tx: "-52px", ty: "-142px", rot: "20deg", color: "#3B82F6", size: 7 },
  { tx: "-18px", ty: "-156px", rot: "-12deg", color: "#F59E0B", size: 9 },
  { tx: "16px", ty: "-154px", rot: "42deg", color: "#10B981", size: 8 },
  { tx: "54px", ty: "-138px", rot: "-24deg", color: "#8B5CF6", size: 7 },
  { tx: "88px", ty: "-112px", rot: "30deg", color: "#10B981", size: 8 },
  { tx: "-104px", ty: "-68px", rot: "-55deg", color: "#F59E0B", size: 6 },
  { tx: "102px", ty: "-64px", rot: "55deg", color: "#3B82F6", size: 7 },
  { tx: "-68px", ty: "-92px", rot: "14deg", color: "#8B5CF6", size: 6 },
  { tx: "70px", ty: "-90px", rot: "-18deg", color: "#F59E0B", size: 6 },
  { tx: "-32px", ty: "-110px", rot: "28deg", color: "#10B981", size: 7 },
  { tx: "34px", ty: "-108px", rot: "-32deg", color: "#3B82F6", size: 7 },
];

export function CelebrationBurst({ burstKey }: CelebrationBurstProps) {
  const [visibleKey, setVisibleKey] = useState(0);

  useEffect(() => {
    if (burstKey <= 0) return;
    setVisibleKey(burstKey);
    const timer = window.setTimeout(() => setVisibleKey(0), 720);
    return () => window.clearTimeout(timer);
  }, [burstKey]);

  if (visibleKey === 0) return null;

  return (
    <div
      key={visibleKey}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[70] flex items-end justify-center overflow-hidden pb-36"
    >
      <div className="relative size-1">
        {SPARKS.map((s, idx) => (
          <span
            key={idx}
            className="celebration-spark absolute left-0 top-0 rounded-full"
            style={
              {
                width: `${s.size}px`,
                height: `${s.size}px`,
                backgroundColor: s.color,
                "--tx": s.tx,
                "--ty": s.ty,
                "--rot": s.rot,
                animationDelay: `${(idx % 4) * 20}ms`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}
