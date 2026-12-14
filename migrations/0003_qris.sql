-- Cara bayar per transaksi. QRIS adalah cara bayar, bukan dompet: uangnya tetap keluar dari dompet yang dipakai scan.
ALTER TABLE transactions ADD COLUMN method TEXT CHECK (method IS NULL OR method IN ('qris'));
