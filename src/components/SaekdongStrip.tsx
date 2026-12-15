interface SaekdongStripProps {
  className?: string;
}

export function SaekdongStrip({ className = 'h-1.5' }: SaekdongStripProps) {
  return (
    <div className={`w-full grid grid-cols-5 shrink-0 ${className}`} aria-hidden="true">
      <div className="bg-[#192A51]" />
      <div className="bg-[#5680B8]" />
      <div className="bg-[#3B639C]" />
      <div className="bg-[#A5BFE0]" />
      <div className="bg-[#25477C]" />
    </div>
  );
}
