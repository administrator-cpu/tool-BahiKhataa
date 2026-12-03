import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../app.js';
import User from '../auth/user.model.js';
import Vendor from '../Vendor/vendor.model.js';
import PurchaseLedger from './purchaseLedger.model.js';
import { connectTestDB, clearTestDB, closeTestDB } from '../../tests/setup.js';

beforeAll(async () => await connectTestDB());
afterEach(async () => await clearTestDB());
afterAll(async () => await closeTestDB());

const setup = async () => {
  const admin = await User.create({ name: 'Admin', email: 'admin@test.com', password: 'Password123', role: 'admin' });
  const vendor = await Vendor.create({ companyName: 'BULK VENDOR', address: 'x' });
  return { vendor, auth: `Bearer ${jwt.sign({ id: admin._id }, process.env.JWT_SECRET)}` };
};

const row = (invoiceNo, baseAmount, extra = {}) => ({
  date: '05-11-2026', invoiceNo, description: 'd', baseAmount, tdsHead: '194C', tdsPercentage: 2, ...extra
});

describe('Vendor bulk upload', () => {
  it('accepts credit notes (negative base amounts) alongside bills and saves them', async () => {
    const { vendor, auth } = await setup();
    const bills = [row('BILL-1', 1000), row('CN-1', -1000), row('CN-2', '-2,500'), row('CN-3', '(500)'), row('BILL-2', '₹ 1,000')];

    const validate = await request(app).post('/api/purchase-ledger/bulk/validate')
      .set('Authorization', auth).send({ vendorId: vendor._id, bills });
    expect(validate.statusCode).toBe(200);
    expect(validate.body.data.hasErrors).toBe(false);

    const byInv = Object.fromEntries(validate.body.data.validatedBills.map((b) => [b.invoiceNo, b]));
    expect(byInv['CN-1']).toMatchObject({ baseAmount: -1000, totalAmount: -1180, tdsAmount: -20, payableAmount: -1160 });
    expect(byInv['CN-2'].baseAmount).toBe(-2500);
    expect(byInv['CN-3'].baseAmount).toBe(-500);
    expect(byInv['BILL-2'].baseAmount).toBe(1000);

    const commit = await request(app).post('/api/purchase-ledger/bulk/commit')
      .set('Authorization', auth).send({ vendorId: vendor._id, bills: validate.body.data.validatedBills });
    expect(commit.statusCode).toBe(201);
    expect(commit.body.data.insertedCount).toBe(5);

    const cn = await PurchaseLedger.findOne({ invoiceNo: 'CN-1' }).lean();
    expect(cn).toMatchObject({ credit: -1160, balanceDue: -1160, debit: 0, tdsAmount: -20 });
  });

  it('still rejects empty, zero and non-numeric base amounts', async () => {
    const { vendor, auth } = await setup();
    const bills = [row('A', 0), row('B', ''), row('C', 'abc'), row('D', '0')];

    const res = await request(app).post('/api/purchase-ledger/bulk/validate')
      .set('Authorization', auth).send({ vendorId: vendor._id, bills });
    expect(res.body.data.hasErrors).toBe(true);
    res.body.data.validatedBills.forEach((b) => {
      expect(b.isValid).toBe(false);
      expect(b.errors[0]).toMatch(/non-zero Base Amount/);
    });
  });
});

describe('Re-upload corrects bills saved with day and month swapped', () => {
  // base 1000, 2% TDS → total 1180, TDS 20, payable 1160 (same maths as the upload)
  const savedBill = (vendor, date, extra = {}) => PurchaseLedger.create({
    vendor: vendor._id, date, invoiceNo: 'DEC-1', description: 'd', credit: 1160, balanceDue: 1160, payableAmount: 1160, ...extra
  });
  const upload = async (vendor, auth, date = '01-12-2026') => {
    const res = await request(app).post('/api/purchase-ledger/bulk/validate')
      .set('Authorization', auth).send({ vendorId: vendor._id, bills: [row('DEC-1', 1000, { date })] });
    return res.body.data;
  };

  it('offers a date fix instead of a duplicate error, and commit moves the saved bill', async () => {
    const { vendor, auth } = await setup();
    const bill = await savedBill(vendor, new Date('2026-01-12T00:00:00Z')); // "01-12-26" read as 12 Jan

    const preview = await upload(vendor, auth);
    expect(preview.hasErrors).toBe(false);
    expect(preview.validatedBills[0]).toMatchObject({ action: 'fix-date', existingBillId: String(bill._id), existingDateLabel: '12 Jan 2026', dateLabel: '01 Dec 2026' });

    const commit = await request(app).post('/api/purchase-ledger/bulk/commit')
      .set('Authorization', auth).send({ vendorId: vendor._id, bills: preview.validatedBills });
    expect(commit.statusCode).toBe(201);
    expect(commit.body.data).toEqual({ insertedCount: 0, datesFixed: 1 });
    expect(await PurchaseLedger.countDocuments()).toBe(1);
    expect((await PurchaseLedger.findById(bill._id)).date.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('also works when the server saved the date in Indian time', async () => {
    const { vendor, auth } = await setup();
    await savedBill(vendor, new Date('2026-01-11T18:30:00Z')); // 12 Jan 00:00 IST
    expect((await upload(vendor, auth)).validatedBills[0].action).toBe('fix-date');
  });

  it('is still a duplicate when the date is already right, not a swap, or the amount differs', async () => {
    const { vendor, auth } = await setup();
    await savedBill(vendor, new Date('2026-12-01T00:00:00Z'));
    expect((await upload(vendor, auth)).validatedBills[0].errors[0]).toMatch(/already exists/);

    await PurchaseLedger.deleteMany({});
    await savedBill(vendor, new Date('2026-02-12T00:00:00Z')); // not the swap of 01-12
    expect((await upload(vendor, auth)).validatedBills[0].errors[0]).toMatch(/already exists/);

    await PurchaseLedger.deleteMany({});
    await savedBill(vendor, new Date('2026-01-12T00:00:00Z'), { credit: 9999 });
    expect((await upload(vendor, auth)).validatedBills[0].errors[0]).toMatch(/already exists/);
  });

  it('refuses a stale date fix and saves nothing', async () => {
    const { vendor, auth } = await setup();
    const bill = await savedBill(vendor, new Date('2026-01-12T00:00:00Z'));
    const preview = await upload(vendor, auth);
    await PurchaseLedger.updateOne({ _id: bill._id }, { date: new Date('2026-03-03T00:00:00Z') }); // changed meanwhile

    const commit = await request(app).post('/api/purchase-ledger/bulk/commit')
      .set('Authorization', auth).send({ vendorId: vendor._id, bills: preview.validatedBills });
    expect(commit.statusCode).toBe(400);
    expect((await PurchaseLedger.findById(bill._id)).date.toISOString()).toBe('2026-03-03T00:00:00.000Z');
  });
});

describe('Vendor bulk upload dates', () => {
  const validate = async (dates) => {
    const { vendor, auth } = await setup();
    const res = await request(app).post('/api/purchase-ledger/bulk/validate')
      .set('Authorization', auth).send({ vendorId: vendor._id, bills: dates.map((d, i) => row(`D-${i}`, 1000, { date: d })) });
    return { vendor, auth, rows: res.body.data.validatedBills, hasErrors: res.body.data.hasErrors };
  };

  it('reads DD-MM-YYYY as day first and shows the saved date', async () => {
    const { rows } = await validate(['01-12-2026', '1-12-2026', ' 15-12-2026 ']);
    expect(rows.map((r) => r.date)).toEqual(['2026-12-01', '2026-12-01', '2026-12-15']);
    expect(rows[0].dateLabel).toBe('01 Dec 2026');
    expect(rows.every((r) => r.isValid)).toBe(true);
  });

  it('rejects 2-digit years, slashes, dots, impossible dates and blanks instead of guessing', async () => {
    const { rows, hasErrors } = await validate(['01-12-26', '01/12/2026', '01.12.2026', '31-02-2026', '12-31-2026', '', '2026-12-01', '01-12-1999']);
    expect(hasErrors).toBe(true);
    rows.forEach((r) => {
      expect(r.isValid).toBe(false);
      expect(r.date).toBeNull();
    });
    expect(rows[0].errors[0]).toMatch(/4 digits/);
    expect(rows[1].errors[0]).toMatch(/use dashes/);
    expect(rows[3].errors[0]).toMatch(/Feb 2026 has no day 31/);
    expect(rows[4].errors[0]).toMatch(/month must be 01-12/);
  });

  it('saves the bill on the date shown in the preview', async () => {
    const { vendor, auth, rows } = await validate(['01-12-2026']);
    const commit = await request(app).post('/api/purchase-ledger/bulk/commit')
      .set('Authorization', auth).send({ vendorId: vendor._id, bills: rows });
    expect(commit.statusCode).toBe(201);
    const saved = await PurchaseLedger.findOne({ invoiceNo: 'D-0' }).lean();
    expect(saved.date.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('saves nothing if any row is invalid, even when the request skips the preview', async () => {
    const { vendor, auth } = await setup();
    const good = { originalRow: 1, date: '2026-12-01', invoiceNo: 'OK-1', description: 'd', baseAmount: 1000, payableAmount: 1180, isValid: true };
    const bad = [
      { ...good, originalRow: 2, invoiceNo: 'BAD-1', date: '01-12-26' },
      { ...good, originalRow: 3, invoiceNo: 'BAD-2', isValid: false },
      { ...good, originalRow: 4, invoiceNo: 'BAD-3', date: '2026-02-31' }
    ];
    const res = await request(app).post('/api/purchase-ledger/bulk/commit')
      .set('Authorization', auth).send({ vendorId: vendor._id, bills: [good, ...bad] });
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/Nothing was saved.*Row 2.*Row 3.*Row 4/);
    expect(await PurchaseLedger.countDocuments()).toBe(0);
  });
});
