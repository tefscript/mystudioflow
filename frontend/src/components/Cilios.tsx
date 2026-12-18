// cilios de um olho fechado, desenho da marca usado no login e nos estados vazios
const TOTAL = 27;

// cada fio e uma lamina: grossa na raiz, fina na ponta, mais longa e aberta no canto externo
const FIOS = Array.from({ length: TOTAL }, (_, i) => {
  const t = 0.03 + (0.95 * i) / (TOTAL - 1);
  const x = 20 + 200 * t;
  const y = 20 + 4 * 34 * t * (1 - t);
  const comp = (24 + 34 * Math.sin(Math.PI * (0.08 + 0.72 * t))) * (i % 2 ? 0.8 : 1);
  const angulo = Math.PI / 2 - (t - 0.38) * 1.75;
  const px = x + Math.cos(angulo) * comp;
  const py = y + Math.sin(angulo) * comp * 0.92;
  const mx = x + Math.cos(angulo) * comp * 0.35;
  const my = y + Math.sin(angulo) * comp * 0.75;
  const n = (v: number) => v.toFixed(1);
  return `M${n(x - 1.1)} ${n(y)}Q${n(mx - 0.7)} ${n(my)} ${n(px)} ${n(py)}Q${n(mx + 0.7)} ${n(my)} ${n(x + 1.1)} ${n(y)}Z`;
}).join("");

export function Cilios({ className }: Readonly<{ className?: string }>) {
  return (
    <svg viewBox="0 0 270 120" fill="currentColor" className={className} aria-hidden="true">
      <path d="M18 18Q120 92 224 17Q120 84 18 18Z" />
      <path d={FIOS} />
    </svg>
  );
}
