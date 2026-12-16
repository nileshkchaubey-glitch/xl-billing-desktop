-- Party type (#90). Additive: every existing Party reads as a customer.
ALTER TABLE parties ADD COLUMN party_type TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK (party_type IN ('CUSTOMER','SUPPLIER','BOTH'));
