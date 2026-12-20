# Bizni Desktop — Offline Acceptance Test

Status: test plan; not yet executed on a physical Windows installation  
Target: Windows 10/11 x64, clean user profile, network adapter disabled  
Branch: `desktop-migration`

## Purpose

Prove that a new installation can be registered and used for normal daily business operations without contacting the internet. A successful TypeScript build or SQLite unit test is not a substitute for this acceptance test.

## Test preparation

1. Obtain the unsigned NSIS installer from the GitHub Actions artifact named `bizni-windows-installer-validation`.
2. Use a clean Windows 10/11 x64 virtual machine or test PC. Do not use production data.
3. Download the installer and copy it to the test machine before disabling networking.
4. Disable Wi-Fi and Ethernet, confirm Windows reports no internet, and keep networking disabled for the entire test.
5. Record the installer version, Windows version, test date, and screenshots of each checkpoint.

## A. Install and first registration

- [ ] Run the installer while offline and complete installation.
- [ ] Launch Bizni from the desktop shortcut while offline.
- [ ] Confirm the first-run registration screen appears without a connection warning.
- [ ] Register the business, branch, owner username, password, PIN, and recovery file.
- [ ] Save the recovery file to removable storage or a separate test folder.
- [ ] Confirm setup completes and the local owner session opens.
- [ ] Close Bizni and launch it again; confirm local login appears.
- [ ] Log in successfully with the owner credentials.
- [ ] Confirm an incorrect password is rejected without locking out the owner permanently.

## B. Master data and opening stock

- [ ] Create a product category and a product with SKU/barcode, cost, selling price, unit, and stock tracking enabled.
- [ ] Create at least one variant.
- [ ] Initialize stock through the supported stock adjustment workflow.
- [ ] Confirm the inventory screen shows the same quantity as the POS catalog.
- [ ] Attempt a stock-out greater than available stock; confirm it is rejected and no ledger entry is written.
- [ ] Restart the application and confirm the product and stock remain available.

## C. Daily POS operation

- [ ] Open a cash session with opening cash.
- [ ] Add products to the cart and complete a cash sale.
- [ ] Complete a second sale using a non-cash payment method configured locally.
- [ ] If split tender is supported by the current build, complete a split-payment sale.
- [ ] Confirm receipt preview/printing works using an installed local printer or PDF printer.
- [ ] Confirm the sales history, payment details, stock balance, and cash movement reflect each sale.
- [ ] Attempt a sale exceeding available stock; confirm checkout is blocked and stock is unchanged.
- [ ] Close the cash session and confirm expected/count differences are shown correctly.

## D. Other essential operations

- [ ] Create a customer and attach the customer to a sale.
- [ ] Create a supplier and record a purchase/stock receipt.
- [ ] Review stock movements and the inventory report.
- [ ] Review sales, payment, receivable, and cash reports for the test date.
- [ ] Confirm date filters use local WIB business dates.
- [ ] Confirm the app remains usable after repeated navigation and restart.

## E. Backup and restore

- [ ] Create a database backup to a location outside the application data directory.
- [ ] Confirm the backup file exists and has non-zero size.
- [ ] Create a test transaction after the backup.
- [ ] Restore the earlier backup using the application restore workflow.
- [ ] Confirm the post-backup test transaction is absent and earlier data is intact.
- [ ] Restart the application, log in, and confirm restored data remains consistent.
- [ ] Preserve a copy of the original test database and logs if restore fails.

## F. Recovery and failure handling

- [ ] On a disposable test profile, verify the recovery-file flow restores local credentials without internet.
- [ ] Verify that a failed/cancelled recovery-file save does not leave a partially registered business.
- [ ] Verify that cancelling backup/restore leaves the current database untouched.
- [ ] Verify that closing the app during a normal completed transaction does not lose the committed sale.
- [ ] Verify that an interrupted checkout can be safely reconciled using its persisted checkout intent and does not create a duplicate sale.

## Pass criteria

The test passes only if every applicable checkbox above is completed while networking remains disabled, no required feature attempts to require cloud authentication, and all money/stock totals reconcile with the local SQLite records. Record any unsupported scenario as **Not implemented**, not as a pass.

## Known scope limits to record honestly

- The local owner registration/login flow exists; cloud identity and email verification are not prerequisites for desktop use.
- Signed offline licensing is not implemented yet.
- LAN/cloud synchronization and Android are not part of this standalone Windows test.
- Physical printer compatibility must be tested with the actual target printer and connection type.
- The GitHub Actions installer artifact is unsigned and intended only for acceptance testing, not customer distribution.
