-- Run this once in the Supabase SQL editor (Dashboard → SQL Editor → New query).
-- Bankroll: starting balance + settings per user, and manual movements (deposits, withdrawals, adjustments).
-- The bankroll itself is not stored: the Dashboard adds the net of every session to the starting balance.
--
-- Safe / additive: creates two new tables, does not touch existing ones.

CREATE TABLE IF NOT EXISTS bankroll_settings (
  user_id           uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  currency          text NOT NULL DEFAULT '€',               -- main currency the bankroll is shown in
  initial_amount    numeric(12,2) NOT NULL DEFAULT 0,        -- balance on start_date
  start_date        date,                                    -- sessions/movements before it don't count (null = all)
  -- { "$": 0.86, "£": 1.17 } — value of 1 unit of each currency in the main currency
  rates             jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- { "ggpoker": "$", "pokerstars": "€" } — overrides the default currency of each room
  platform_currency jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE bankroll_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bankroll_settings owner" ON bankroll_settings;
CREATE POLICY "bankroll_settings owner" ON bankroll_settings
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS bankroll_movements (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date       date NOT NULL DEFAULT current_date,
  amount     numeric(12,2) NOT NULL,                         -- signed: withdrawals are negative
  currency   text NOT NULL DEFAULT '€',
  kind       text NOT NULL DEFAULT 'adjustment' CHECK (kind IN ('deposit', 'withdrawal', 'adjustment')),
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bankroll_movements_user_idx ON bankroll_movements (user_id, date DESC);

ALTER TABLE bankroll_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bankroll_movements owner" ON bankroll_movements;
CREATE POLICY "bankroll_movements owner" ON bankroll_movements
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
