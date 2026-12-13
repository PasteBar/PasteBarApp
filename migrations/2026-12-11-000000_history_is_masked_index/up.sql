-- A copy of a Secret item is found by its value among the few Secret items, not the whole history
CREATE INDEX IF NOT EXISTS idx_is_masked ON clipboard_history(is_masked);
