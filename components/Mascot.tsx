/**
 * Mascotte d'accueil : « Agent Quille », quille de bowling super-agent aux couleurs Magic Parc.
 * Arrivée en roulé-boulé depuis la gauche, puis flottement + balancement, bulle de bienvenue.
 * Chaque mouvement est sur son propre calque (sinon les animations de transform s'écrasent).
 */
export function Mascot() {
  return (
    <div className="mascot" aria-hidden="false">
      <div className="mascot-bubble" role="status">
        Bienvenue dans l&apos;inventaire du Magic Parc&nbsp;!
        <br />
        Bonne chance pour ta mission, agent&nbsp;!
      </div>
      <div className="mascot-roll">
        <div className="mascot-float">
          <div className="mascot-sway">
            <AgentQuille />
          </div>
        </div>
      </div>
    </div>
  );
}

function AgentQuille() {
  return (
    <svg viewBox="0 0 140 210" className="mascot-svg" role="img" aria-label="Agent Quille, la mascotte de Magic Parc">
      {/* Cape */}
      <path d="M44 78 C20 110 14 160 22 196 L70 182 L118 196 C126 160 120 110 96 78 Z" fill="#2a7e74" />
      <path d="M44 78 C30 112 28 150 34 190 L70 182 Z" fill="#014c45" opacity="0.35" />
      {/* Corps de la quille */}
      <path
        d="M70 10 C88 10 94 26 90 42 C87 54 80 58 82 68 C84 82 112 102 112 144 C112 176 94 198 70 198 C46 198 28 176 28 144 C28 102 56 82 58 68 C60 58 53 54 50 42 C46 26 52 10 70 10 Z"
        fill="#ffffff"
        stroke="#002f29"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {/* Bandes du col */}
      <path d="M57 66 Q70 71 83 66" stroke="#2a7e74" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M58 75 Q70 80 82 75" stroke="#7db8b4" strokeWidth="4" fill="none" strokeLinecap="round" />
      {/* Masque d'agent */}
      <path d="M47 28 Q70 20 93 28 L91 42 Q70 36 49 42 Z" fill="#002f29" />
      <path d="M93 30 L106 24 L102 36 Z" fill="#002f29" />
      <ellipse cx="60" cy="33" rx="6" ry="4.5" fill="#ffffff" />
      <ellipse cx="80" cy="33" rx="6" ry="4.5" fill="#ffffff" />
      <circle cx="61" cy="33.5" r="2.2" fill="#002f29" />
      <circle cx="81" cy="33.5" r="2.2" fill="#002f29" />
      {/* Sourire */}
      <path d="M62 49 Q70 55 78 49" stroke="#002f29" strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* Écusson MP */}
      <circle cx="70" cy="132" r="22" fill="#bddad5" stroke="#014c45" strokeWidth="4" />
      <text x="70" y="140" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="21" fill="#014c45">
        MP
      </text>
      {/* Bras / poings sur les hanches */}
      <path d="M34 118 Q18 124 22 140" stroke="#002f29" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="22" cy="142" r="6" fill="#ffffff" stroke="#002f29" strokeWidth="3.5" />
      <path d="M106 118 Q122 124 118 140" stroke="#002f29" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="118" cy="142" r="6" fill="#ffffff" stroke="#002f29" strokeWidth="3.5" />
    </svg>
  );
}
