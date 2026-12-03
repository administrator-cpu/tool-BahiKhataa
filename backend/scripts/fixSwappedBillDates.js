// Finds vendor bills whose day and month were swapped by the old bulk upload
// ("01-12-26" was read as 12 Jan 2026 instead of 1 Dec 2026), and optionally fixes them.
//
// Usage (from backend/):
//   npm run fix:bill-dates                                → list suspected bills (read-only)
//   npm run fix:bill-dates -- --vendor "ACME TELECOM"     → only one vendor (name or id)
//   npm run fix:bill-dates -- --csv                       → also write swapped-bill-dates.csv
//   npm run fix:bill-dates -- --fix                       → correct every listed bill
//
// A bill is listed when its day is 1-12 (so day and month can be swapped), the swapped date
// is close to when the bill was uploaded, and the stored date is far from it.
// Always run without --fix first and check the list.
import 'dotenv/config';
import fs from 'fs';
import mongoose from 'mongoose';
import Vendor from '../src/modules/Vendor/vendor.model.js';
import PurchaseLedger from '../src/modules/PurchaseLedger/purchaseLedger.model.js';

const args = process.argv.slice(2);
const argValue = (flag) => {
  const i = args.indexOf(flag);
  return i !== -1 ? args[i + 1] : undefined;
};
const vendorArg = argValue('--vendor');
const applyFix = args.includes('--fix');
const writeCsv = args.includes('--csv');

const DAY = 24 * 60 * 60 * 1000;
const WINDOW_BEFORE_UPLOAD = 75 * DAY; // bills are usually uploaded within ~2 months of their date
const WINDOW_AFTER_UPLOAD = 31 * DAY;
const IST_OFFSET = 330 * 60 * 1000;

// Calendar date as seen in India, whichever timezone the server saved it in
const istParts = (date) => {
  const d = new Date(date.getTime() + IST_OFFSET);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};
const fmt = (p) => `${String(p.d).padStart(2, '0')}-${String(p.m).padStart(2, '0')}-${p.y}`;
const nearUpload = (date, createdAt) =>
  date.getTime() >= createdAt.getTime() - WINDOW_BEFORE_UPLOAD && date.getTime() <= createdAt.getTime() + WINDOW_AFTER_UPLOAD;

const findVendor = async (value) => {
  if (mongoose.isValidObjectId(value)) {
    const byId = await Vendor.findById(value).lean();
    if (byId) return byId;
  }
  return Vendor.findOne({ companyName: value.trim().toUpperCase() }).lean();
};

const run = async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set in .env');
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Database: ${mongoose.connection.name}${applyFix ? '   (FIX MODE)' : '   (read-only)'}\n`);

  const filter = { credit: { $ne: 0 }, date: { $ne: null } };
  if (vendorArg) {
    const vendor = await findVendor(vendorArg);
    if (!vendor) {
      console.log(`No vendor found for "${vendorArg}" (use the exact company name or the vendor id).`);
      process.exitCode = 1;
      return;
    }
    filter.vendor = vendor._id;
  }

  const bills = await PurchaseLedger.find(filter).select('vendor date createdAt invoiceNo credit status').populate('vendor', 'companyName').lean();

  const suspects = [];
  bills.forEach((b) => {
    if (!b.createdAt) return;
    const p = istParts(new Date(b.date));
    if (p.d > 12 || p.d === p.m) return; // can't be a swap, or swapping changes nothing
    const swapped = { y: p.y, m: p.d, d: p.m };
    const swappedDate = new Date(Date.UTC(swapped.y, swapped.m - 1, swapped.d));
    const created = new Date(b.createdAt);
    if (nearUpload(swappedDate, created) && !nearUpload(new Date(b.date), created)) {
      suspects.push({ bill: b, current: fmt(p), proposed: fmt(swapped), swappedDate });
    }
  });

  console.log(`Bills checked: ${bills.length}`);
  console.log(`Suspected swapped dates: ${suspects.length}\n`);
  if (suspects.length === 0) return;

  const rows = suspects.map((s) => ({
    vendor: s.bill.vendor?.companyName || String(s.bill.vendor),
    invoiceNo: s.bill.invoiceNo || '',
    amount: s.bill.credit,
    status: s.bill.status,
    uploadedOn: fmt(istParts(new Date(s.bill.createdAt))),
    currentDate: s.current,
    correctDate: s.proposed
  }));
  console.table(rows);

  if (writeCsv) {
    const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = ['Vendor,Invoice No,Amount,Status,Uploaded On,Current Date,Correct Date']
      .concat(rows.map((r) => [r.vendor, r.invoiceNo, r.amount, r.status, r.uploadedOn, r.currentDate, r.correctDate].map(esc).join(',')));
    fs.writeFileSync('swapped-bill-dates.csv', lines.join('\n'));
    console.log('\nWrote swapped-bill-dates.csv');
  }

  if (!applyFix) {
    console.log('\nNothing changed. Check the list, then run again with --fix to correct these bills.');
    return;
  }

  let fixed = 0;
  for (const s of suspects) {
    // updateOne bumps updatedAt, so the sync API passes the new date on to Ledgerly
    const res = await PurchaseLedger.updateOne({ _id: s.bill._id, date: s.bill.date }, { $set: { date: s.swappedDate } });
    fixed += res.modifiedCount;
  }
  console.log(`\nFixed ${fixed} of ${suspects.length} bills.`);
};

run()
  .catch((err) => {
    console.error('❌', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
