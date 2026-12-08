CREATE TABLE IF NOT EXISTS items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  brand TEXT,
  department TEXT NOT NULL CHECK (department IN ('Opérations', 'Activités', 'F&B', 'Events', 'Autre')),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  photo_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS items_department_idx ON items (department);
CREATE INDEX IF NOT EXISTS items_updated_at_idx ON items (updated_at DESC);
