import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** Bamako la nuit : ciel étoilé, collines, fleuve Niger et la Tour de l'Afrique éclairée (silhouette stylisée). */
function NightScene({ tx }: { tx: number }) {
  const ty = 640;
  const stars = Array.from({ length: 40 }, (_, i) => (
    <circle key={i} cx={(i * 137) % 1200} cy={(i * 53) % 320} r={i % 3 ? 1 : 1.8} fill="#fff" opacity={0.3 + (i % 5) / 8} />
  ));
  const blocks: [number, number, number][] = [[60, 60, 90], [150, 40, 60], [200, 80, 120], [290, 50, 70], [350, 70, 150], [430, 40, 80], [480, 90, 100],
    [800, 50, 60], [880, 60, 90], [950, 40, 130], [1000, 90, 70], [1100, 60, 110]];
  return (
    <svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="asky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060d2b" /><stop offset=".6" stopColor="#0f2466" /><stop offset="1" stopColor="#24307a" /></linearGradient>
        <radialGradient id="ahalo"><stop offset="0" stopColor="#f39314" stopOpacity=".35" /><stop offset="1" stopColor="#f39314" stopOpacity="0" /></radialGradient>
        <linearGradient id="ariv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0c1c52" /><stop offset="1" stopColor="#060d2b" /></linearGradient>
      </defs>
      <rect width="1200" height="800" fill="url(#asky)" />
      {stars}
      <circle cx="980" cy="140" r="34" fill="#f5f0e0" opacity=".9" />
      <path d="M0 560 C150 480 260 520 380 470 C470 430 560 500 640 490 C760 470 900 420 1040 470 C1110 495 1160 480 1200 470 L1200 640 L0 640 Z" fill="#081335" opacity=".85" />
      {blocks.map(([x, w, h]) => (
        <g key={x}>
          <rect x={x} y={640 - h} width={w} height={h} fill="#0a1640" />
          {Array.from({ length: Math.floor(h / 22) }, (_, k) => <rect key={k} x={x + 10} y={640 - h + 10 + k * 22} width="6" height="8" fill="#ffcf7a" opacity={(x + k) % 3 ? 0.7 : 0.2} />)}
        </g>
      ))}
      <ellipse cx={tx} cy={ty - 300} rx="140" ry="300" fill="url(#ahalo)" />
      <g fill="#0b1a4a">
        <path d={`M${tx - 70} ${ty} C${tx - 40} ${ty - 40} ${tx - 30} ${ty - 120} ${tx - 18} ${ty - 200} L${tx + 18} ${ty - 200} C${tx + 30} ${ty - 120} ${tx + 40} ${ty - 40} ${tx + 70} ${ty} Z`} />
        <rect x={tx - 14} y={ty - 420} width="28" height="230" />
        <rect x={tx - 22} y={ty - 330} width="44" height="10" /><rect x={tx - 22} y={ty - 280} width="44" height="10" />
        <ellipse cx={tx} cy={ty - 455} rx="42" ry="40" />
        <rect x={tx - 16} y={ty - 505} width="32" height="18" rx="4" />
      </g>
      <g fill="#f39314" opacity=".9">
        {[-18, 0, 18].map((d) => <circle key={d} cx={tx + d} cy={ty - 455} r="4" />)}
        {[-10, 10].map((d) => <g key={d}><circle cx={tx + d} cy={ty - 472} r="3" /><circle cx={tx + d} cy={ty - 438} r="3" /></g>)}
      </g>
      <rect y="640" width="1200" height="160" fill="url(#ariv)" />
      {[660, 690, 720, 760].map((y, i) => <rect key={y} x={200 + i * 120} y={y} width={300 - i * 40} height="2" fill="#fff" opacity=".18" />)}
      <rect x={tx - 6} y="650" width="12" height="120" fill="#f39314" opacity=".25" />
    </svg>
  );
}

/** Cadre commun Connexion / Créer un compte (proposition B « Bamako la nuit »). */
export function AuthShell({ tab, children }: { tab: "login" | "signup"; children: ReactNode }) {
  return (
    <div className="ab">
      <div className="ab-scene ab-pc"><NightScene tx={640} /></div>
      <div className="ab-scene ab-mob"><NightScene tx={600} /></div>
      <div className="ab-left">
        <span className="logo-txt">Mon Colis <span>Mali</span></span>
        <div>
          <h2>Vos colis arrivent à <em>Bamako</em>. Suivez-les pas à pas.</h2>
          <p>Enregistrés à l'entrepôt, partis, arrivés : vous êtes prévenu à chaque étape, avec votre code de retrait.</p>
          <div className="ab-chips"><span>Chine → Bamako</span><span>Dubaï → Bamako</span><span>Avion · Bateau</span></div>
        </div>
        <span />
      </div>
      <main className="ab-right">
        <div className="ab-inner">
          <nav className="ab-tabs" aria-label="Connexion ou création de compte">
            <Link to="/connexion" className={tab === "login" ? "on" : ""} aria-current={tab === "login" ? "page" : undefined}>Connexion</Link>
            <Link to="/inscription" className={tab === "signup" ? "on" : ""} aria-current={tab === "signup" ? "page" : undefined}>Créer un compte</Link>
          </nav>
          {children}
        </div>
      </main>
    </div>
  );
}
