-- Skema awal Tabungan. Semua nominal dalam Rupiah (bilangan bulat).
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'ink' CHECK (color IN ('ink','accent','warning','expense')),
  onboarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE otp_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_sent_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE wallets (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('rekening','ewallet','tunai','tabungan')),
  owner_id INTEGER REFERENCES users(id), -- NULL = berdua
  emoji TEXT NOT NULL,
  initial_balance INTEGER NOT NULL DEFAULT 0,
  in_total INTEGER NOT NULL DEFAULT 1,
  is_wedding INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
  budget INTEGER CHECK (budget IS NULL OR budget >= 0),
  sort INTEGER NOT NULL DEFAULT 0,
  UNIQUE (name, kind)
);

CREATE TABLE goals (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  target INTEGER NOT NULL CHECK (target > 0),
  target_date TEXT NOT NULL, -- YYYY-MM
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE goal_contribs (
  id INTEGER PRIMARY KEY,
  goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  date TEXT NOT NULL,
  note TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id)
);
CREATE INDEX idx_goal_contribs_goal ON goal_contribs(goal_id);

CREATE TABLE vendor_categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  emoji TEXT NOT NULL,
  budget INTEGER NOT NULL DEFAULT 0 CHECK (budget >= 0),
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE vendors (
  id INTEGER PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES vendor_categories(id),
  name TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
  package TEXT,
  link TEXT,
  status TEXT NOT NULL DEFAULT 'kandidat' CHECK (status IN ('kandidat','survey','deal')),
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_vendors_category ON vendors(category_id);

CREATE TABLE vendor_likes (
  vendor_id INTEGER NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (vendor_id, user_id)
);

CREATE TABLE vendor_notes (
  id INTEGER PRIMARY KEY,
  vendor_id INTEGER NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_vendor_notes_vendor ON vendor_notes(vendor_id);

CREATE TABLE recurring (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('expense','income','transfer')),
  title TEXT NOT NULL,
  emoji TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
  wallet_id INTEGER NOT NULL REFERENCES wallets(id),
  to_wallet_id INTEGER REFERENCES wallets(id),
  category_id INTEGER REFERENCES categories(id),
  auto INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  start_date TEXT NOT NULL, -- tidak mencatat otomatis untuk jatuh tempo sebelum tanggal ini
  user_id INTEGER NOT NULL REFERENCES users(id)
);

CREATE TABLE transactions (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('expense','income','transfer')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  title TEXT NOT NULL,
  category_id INTEGER REFERENCES categories(id),
  wallet_id INTEGER NOT NULL REFERENCES wallets(id),
  to_wallet_id INTEGER REFERENCES wallets(id),
  date TEXT NOT NULL, -- YYYY-MM-DD (waktu lokal)
  note TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  user_id INTEGER NOT NULL REFERENCES users(id),
  vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
  vendor_pay_kind TEXT CHECK (vendor_pay_kind IS NULL OR vendor_pay_kind IN ('dp','termin','pelunasan')),
  recurring_id INTEGER REFERENCES recurring(id) ON DELETE SET NULL,
  recurring_month TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (type <> 'transfer' OR (to_wallet_id IS NOT NULL AND to_wallet_id <> wallet_id))
);
CREATE INDEX idx_tx_date ON transactions(date DESC, id DESC);
CREATE INDEX idx_tx_wallet ON transactions(wallet_id);
CREATE INDEX idx_tx_to_wallet ON transactions(to_wallet_id);
CREATE INDEX idx_tx_category ON transactions(category_id);
CREATE INDEX idx_tx_vendor ON transactions(vendor_id);
CREATE UNIQUE INDEX idx_tx_recurring_once ON transactions(recurring_id, recurring_month) WHERE recurring_id IS NOT NULL;

CREATE TABLE refs (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  link TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE photos (
  id INTEGER PRIMARY KEY,
  r2_key TEXT NOT NULL UNIQUE,
  thumb_key TEXT,
  owner_type TEXT NOT NULL CHECK (owner_type IN ('vendor','ref','transaction')),
  owner_id INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_photos_owner ON photos(owner_type, owner_id);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT INTO categories (name, emoji, kind, sort) VALUES
  ('Makan','🍜','expense',1),('Belanja','🛍️','expense',2),('Tagihan','🧾','expense',3),
  ('Hiburan','🎬','expense',4),('Transportasi','🚗','expense',5),('Kesehatan','💊','expense',6),
  ('Rumah','🏠','expense',7),('Hadiah','🎁','expense',8),('Nikah','💍','expense',9),
  ('Pendidikan','📚','expense',10),('Lainnya','📦','expense',11),
  ('Gaji','💰','income',1),('Freelance','💼','income',2),('Hadiah','🎁','income',3),('Lainnya','📦','income',4);

INSERT INTO vendor_categories (name, emoji, sort) VALUES
  ('Venue','🏛️',1),('Catering','🍽️',2),('Foto & video','📸',3),('MUA','💄',4),
  ('Dekorasi','🌸',5),('Busana','👗',6),('Undangan','💌',7);
