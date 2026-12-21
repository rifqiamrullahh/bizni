ALTER TABLE store_settings ADD COLUMN receipt_header TEXT NOT NULL DEFAULT '' CHECK(length(receipt_header)<=300);
ALTER TABLE store_settings ADD COLUMN receipt_footer TEXT NOT NULL DEFAULT 'Terima kasih telah berbelanja.' CHECK(length(receipt_footer)<=300);
