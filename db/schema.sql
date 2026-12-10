CREATE TABLE IF NOT EXISTS items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  brand TEXT,
  department TEXT NOT NULL CHECK (department IN ('Opérations', 'Activités', 'F&B', 'Events', 'Technique', 'Autre')),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  photo_url TEXT,
  event TEXT,                 -- évènement lié (optionnel, saisi librement)
  note TEXT,                  -- note libre (optionnelle)
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS items_department_idx ON items (department);
CREATE INDEX IF NOT EXISTS items_updated_at_idx ON items (updated_at DESC);

-- Mise à jour d'une base existante
ALTER TABLE items ADD COLUMN IF NOT EXISTS event TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS note TEXT;

-- Bons cadeaux (onglet protégé par le mot de passe administrateur)
CREATE TABLE IF NOT EXISTS gift_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,                                  -- nom de l'article / du bon
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  value_chf NUMERIC(10,2) CHECK (value_chf >= 0),      -- valeur unitaire en CHF
  location TEXT,                                       -- emplacement de stockage
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Département « Technique » sur une base existante
ALTER TABLE items DROP CONSTRAINT IF EXISTS items_department_check;
ALTER TABLE items ADD CONSTRAINT items_department_check
  CHECK (department IN ('Opérations', 'Activités', 'F&B', 'Events', 'Technique', 'Autre'));

-- Objets trouvés
CREATE TABLE IF NOT EXISTS lost_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  photo_url TEXT,
  found_date DATE,              -- date où l'objet a été trouvé
  returned_date DATE,           -- date de récupération (NULL = encore perdu)
  returned_first_name TEXT,     -- personne venue le récupérer
  returned_last_name TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Téléphone de la personne venue récupérer l'objet
ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS returned_phone TEXT;

-- Contact du propriétaire (optionnel : renseigné seulement si owner_contacted = true)
ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS owner_contacted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS owner_first_name TEXT;
ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS owner_last_name TEXT;
ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS owner_phone TEXT;

-- Employé qui a trouvé l'objet (obligatoire dans l'app)
ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS found_by TEXT;

-- Module Gestion des Stocks F&B : une ligne par bon de livraison (document JSON versionné)
CREATE TABLE IF NOT EXISTS fnb_sessions (
  id UUID PRIMARY KEY,
  data JSONB NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS fnb_sessions_created_idx ON fnb_sessions (created_at DESC);

-- Mémoire « désignation du bon → produit Odoo » (réconciliation des noms)
CREATE TABLE IF NOT EXISTS fnb_product_aliases (
  supplier_id INTEGER NOT NULL DEFAULT 0,
  alias_key TEXT NOT NULL,
  raw_description TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  product_name TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (supplier_id, alias_key)
);
CREATE INDEX IF NOT EXISTS fnb_product_aliases_key_idx ON fnb_product_aliases (alias_key);
