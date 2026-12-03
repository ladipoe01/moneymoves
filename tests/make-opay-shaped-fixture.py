"""Build the OPay-shaped .xlsx fixture for tests/accuracy-check.mjs.

SYNTHETIC and fictional (invented person "Ada Byron Lovelace", invented
account number, invented amounts). Nothing here comes from any real
statement.

The fixture mimics the real OPay export's shape AND its bug: a title
block (rows 1-6, one blank), the header on row 7, data from row 8, and a
stored dimension that starts at row 10 (A10:H15) — so a parser that
trusts ws['!ref'] silently drops the header and the first two data rows.
openpyxl writes the dimension from the cells, so the dimension is patched
in the zip afterwards (the cells themselves are all present, exactly like
the real file).

Run: python3 tests/make-opay-shaped-fixture.py
Writes: tests/fixtures/opay-shaped-wrong-ref.xlsx
"""
import zipfile, shutil, pathlib

OUT = pathlib.Path(__file__).parent / "fixtures" / "opay-shaped-wrong-ref.xlsx"
OUT.parent.mkdir(parents=True, exist_ok=True)

import openpyxl
wb = openpyxl.Workbook()
ws = wb.active
ws.title = "Wallet Account Transactions"
rows = [
    ["Wallet Account Statement", "", "", "", "Date Printed", "03 Dec 2026 13:04:09", "", ""],
    ["Account Name", "ADA BYRON LOVELACE", "Account Number", "1234567890", "", "", "", ""],
    ["Account Type", "Wallet Account", "Period", "01 Jan 2026-02 Dec 2026", "", "", "", ""],
    ["Opening Balance", "₦0.00", "Total Debit", "₦1,000,000.00", "Debit Count", "4", "", ""],
    ["Closing Balance", "₦0.00", "Total Credit", "₦1,000,000.00", "Credit Count", "4", "", ""],
    ["", "", "", "", "", "", "", ""],
    ["Trans. Date", "Value Date", "Description", "Debit(₦)", "Credit(₦)", "Balance After(₦)", "Channel", "Transaction Reference"],
    ["01 Jan 2026 08:00:00", "01 Jan 2026", "Transfer to ADA BYRON LOVELACE | TestPay", "292,500.00", "--", "0.00", "Mobile", "111111111111111111111111"],
    ["01 Jan 2026 08:01:00", "01 Jan 2026", "Withdrawal and Payment", "--", "292,500.00", "292,500.00", "Mobile", "222222222222222222222222"],
    ["02 Jan 2026 10:00:00", "02 Jan 2026", "Salary from Acme Corp", "--", "500,000.00", "792,500.00", "Mobile", "333333333333333333333333"],
    ["03 Jan 2026 12:00:00", "03 Jan 2026", "SHOPRITE LEKKI", "120,000.00", "--", "672,500.00", "Mobile", "444444444444444444444444"],
    ["04 Jan 2026 14:00:00", "04 Jan 2026", "Auto-save to Wealth Balance", "50,000.00", "--", "622,500.00", "Mobile", "555555555555555555555555"],
    ["05 Jan 2026 09:00:00", "05 Jan 2026", "Transfer from ADA LOVELACE | TestBank", "--", "25,000.00", "647,500.00", "Mobile", "666666666666666666666666"],
    ["06 Jan 2026 11:00:00", "06 Jan 2026", "Transfer to Adaeze Okafor", "75,000.00", "--", "572,500.00", "Mobile", "777777777777777777777777"],
    ["07 Jan 2026 13:00:00", "07 Jan 2026", "Transfer from Chidi Nwosu", "--", "200,000.00", "772,500.00", "Mobile", "888888888888888888888888"],
]
for r in rows:
    ws.append(r)
tmp = OUT.with_suffix(".tmp.xlsx")
wb.save(tmp)

# Patch the stored dimension: A1:H15 -> A10:H15 (the cells stay put).
zin = zipfile.ZipFile(tmp)
zout = zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED)
for item in zin.infolist():
    data = zin.read(item.filename)
    if item.filename == "xl/worksheets/sheet1.xml":
        text = data.decode("utf-8")
        assert 'ref="A1:H15"' in text, f"dimension not found in sheet xml: {text[:400]}"
        text = text.replace('ref="A1:H15"', 'ref="A10:H15"')
        data = text.encode("utf-8")
    zout.writestr(item, data)
zout.close()
zin.close()
tmp.unlink()
print(f"wrote {OUT} (dimension patched to A10:H15)")
