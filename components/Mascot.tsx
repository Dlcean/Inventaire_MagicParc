/**
 * Mascotte d'accueil : « Agent MP », super-héros original aux couleurs Magic Parc.
 * Arrivée en roulé-boulé depuis la gauche, puis flottement + balancement, bulle de bienvenue.
 * Chaque mouvement est sur son propre calque (sinon les animations de transform s'écrasent).
 */
/** flying = true : le héros décolle et s'envole vers la droite (après validation du code). */
export function Mascot({ flying = false }: { flying?: boolean }) {
  return (
    <div className={`mascot${flying ? " is-flying" : ""}`} aria-hidden="false">
      <div className="mascot-bubble" role="status">
        Bienvenue dans l&apos;inventaire du Magic Parc&nbsp;!
        <br />
        Bonne chance pour ta mission, agent&nbsp;!
      </div>
      <div className="mascot-fly">
        <div className="mascot-roll">
          <div className="mascot-float">
            <div className="mascot-sway">
              <AgentQuille />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AgentQuille() {
  // « Agent MP » : super-héros original de Magic Parc (style cartoon, bras ouverts)
  const line = "#002f29";
  return (
    <svg viewBox="0 0 180 230" className="mascot-svg" role="img" aria-label="Agent MP, le super-héros de Magic Parc">
      {/* Cape */}
      <path d="M58 104 C40 140 30 180 28 214 L152 214 C150 180 140 140 122 104 Z" fill="#014c45" stroke={line} strokeWidth="3" strokeLinejoin="round" />
      <path d="M90 108 L60 214 L120 214 Z" fill="#002f29" opacity="0.25" />
      {/* Jambes + bottes */}
      <rect x="66" y="160" width="20" height="40" rx="8" fill="#2a7e74" stroke={line} strokeWidth="3" />
      <rect x="94" y="160" width="20" height="40" rx="8" fill="#2a7e74" stroke={line} strokeWidth="3" />
      <path d="M62 196 h26 v8 a6 6 0 0 1 -6 6 h-22 a6 6 0 0 1 -6 -6 a8 8 0 0 1 8 -8 Z" fill="#bddad5" stroke={line} strokeWidth="3" strokeLinejoin="round" />
      <path d="M92 196 h26 a8 8 0 0 1 8 8 a6 6 0 0 1 -6 6 h-22 a6 6 0 0 1 -6 -6 Z" fill="#bddad5" stroke={line} strokeWidth="3" strokeLinejoin="round" />
      {/* Bras ouverts */}
      <path d="M64 112 Q40 112 26 96" stroke={line} strokeWidth="17" fill="none" strokeLinecap="round" />
      <path d="M64 112 Q40 112 26 96" stroke="#2a7e74" strokeWidth="11" fill="none" strokeLinecap="round" />
      <path d="M116 112 Q140 112 154 96" stroke={line} strokeWidth="17" fill="none" strokeLinecap="round" />
      <path d="M116 112 Q140 112 154 96" stroke="#2a7e74" strokeWidth="11" fill="none" strokeLinecap="round" />
      {/* Gants */}
      <circle cx="22" cy="91" r="10" fill="#bddad5" stroke={line} strokeWidth="3" />
      <path d="M15 84 L11 76 M21 81 L20 72 M27 83 L30 75" stroke={line} strokeWidth="3" strokeLinecap="round" />
      <circle cx="158" cy="91" r="10" fill="#bddad5" stroke={line} strokeWidth="3" />
      <path d="M165 84 L169 76 M159 81 L160 72 M153 83 L150 75" stroke={line} strokeWidth="3" strokeLinecap="round" />
      {/* Torse */}
      <path d="M62 102 Q90 94 118 102 L114 162 Q90 168 66 162 Z" fill="#2a7e74" stroke={line} strokeWidth="3" strokeLinejoin="round" />
      {/* Ceinture */}
      <path d="M66 150 Q90 156 114 150 L114 160 Q90 166 66 160 Z" fill="#014c45" stroke={line} strokeWidth="2.5" />
      <rect x="83" y="151" width="14" height="10" rx="3" fill="#bddad5" stroke={line} strokeWidth="2" />
      {/* Écusson étoile MP */}
      <circle cx="90" cy="125" r="16" fill="#bddad5" stroke={line} strokeWidth="3" />
      <text x="90" y="131.5" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="16" fill="#014c45">MP</text>
      {/* Tête */}
      <circle cx="90" cy="58" r="40" fill="#f6d3b3" stroke={line} strokeWidth="3" />
      {/* Cheveux */}
      <path d="M52 52 C50 26 70 14 92 16 C112 17 130 30 128 54 C122 40 112 34 100 34 C104 28 100 24 96 24 C92 34 78 38 64 38 C58 42 54 46 52 52 Z" fill={line} />
      {/* Loup d'agent */}
      <path d="M50 56 Q90 44 130 56 Q128 72 112 72 Q100 72 90 64 Q80 72 68 72 Q52 72 50 56 Z" fill="#014c45" stroke={line} strokeWidth="2.5" />
      <path d="M130 56 L144 50 L138 62 Z" fill="#014c45" />
      <ellipse cx="72" cy="61" rx="8" ry="6.5" fill="#ffffff" />
      <ellipse cx="108" cy="61" rx="8" ry="6.5" fill="#ffffff" />
      <circle cx="73" cy="62" r="3.4" fill={line} />
      <circle cx="109" cy="62" r="3.4" fill={line} />
      <circle cx="74.3" cy="60.6" r="1.1" fill="#ffffff" />
      <circle cx="110.3" cy="60.6" r="1.1" fill="#ffffff" />
      {/* Joues + sourire */}
      <ellipse cx="64" cy="80" rx="6" ry="4" fill="#7db8b4" opacity="0.45" />
      <ellipse cx="116" cy="80" rx="6" ry="4" fill="#7db8b4" opacity="0.45" />
      <path d="M76 80 Q90 96 104 80 Q90 86 76 80 Z" fill={line} />
      <path d="M82 86 Q90 91 98 86 Q90 88 82 86 Z" fill="#e8848a" />
    </svg>
  );
}
