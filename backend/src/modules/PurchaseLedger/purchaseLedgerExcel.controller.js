import excelJS from 'exceljs';
import mongoose from 'mongoose';
import PurchaseLedger from './purchaseLedger.model.js';
import Vendor from '../Vendor/vendor.model.js';
import AppError from '../../utils/AppError.js';
import catchAsync from '../../utils/catchAsync.js';

// 🛠️ HELPER: Strict truncation
const toWhole = (num) => Math.trunc(Number(num) || 0);

// ==========================================
// 📊 EXPORT TDS REPORT (EXCEL)
// ==========================================
export const exportTdsReport = catchAsync(async (req, res, next) => {
  const { fromDate, toDate } = req.query;
  const query = {
    status: 'approved',
    $or: [
      // Scenario A: Deducted on the bill. Credit can be negative (credit note) -> TDS reversal
      { credit: { $ne: 0 }, tdsAmount: { $nin: [0, null] } },
      { credit: { $ne: 0 }, tdsHead: { $nin: [null, ''] } }, // Scenario A fallback
      { debit: { $gt: 0 }, 'bankInfo.bankName': 'TDS Deduction' } // Scenario B: Deducted via separate entry
    ]
  };

  if (fromDate || toDate) {
    query.date = {};
    if (fromDate) query.date.$gte = new Date(fromDate);
    if (toDate) {
      // Inclusive of the whole "to" day
      const endOfDay = new Date(toDate);
      endOfDay.setUTCHours(23, 59, 59, 999);
      query.date.$lte = endOfDay;
    }
  }

  const logs = await PurchaseLedger.find(query)
    .populate('vendor', 'companyName panNumber')
    .populate('allocations.billId', 'invoiceNo')
    .sort({ date: 1 })
    .lean();

  if (!logs || logs.length === 0) {
    return next(new AppError('No TDS records found for this period to generate a report.', 404));
  }

  const workbook = new excelJS.Workbook();
  const worksheet = workbook.addWorksheet('Vendor TDS Report');

  worksheet.columns = [
    { header: 'Date', key: 'billDate', width: 15 },
    { header: 'Name of the Party', key: 'vendorName', width: 45 },
    { header: 'PAN', key: 'vendorPan', width: 20 },
    { header: 'Section', key: 'tdsHead', width: 15 },
    { header: 'Rate', key: 'tdsRate', width: 15 },
    { header: 'Base Amount', key: 'baseAmount', width: 20 },
    { header: 'Actual TDS', key: 'tdsAmount', width: 20 },
  ];

  worksheet.getRow(1).font = { bold: true };
  worksheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' }
  };

  logs.forEach((log) => {
    let actualTdsHead = 'N/A';
    let actualTdsRate = '0%';
    let actualBaseAmount = 0;
    let actualTdsAmount = 0;
    let entryTypeLabel = '';

    if (log.credit) {
      // TDS deducted on the bill itself (negative for a credit note reversing TDS)
      actualTdsHead = log.tdsHead || 'N/A';
      actualTdsRate = log.tdsPercentage ? `${log.tdsPercentage}%` : '0%';
      actualBaseAmount = log.baseAmount || 0;
      actualTdsAmount = log.tdsAmount || 0;
      if (actualTdsAmount < 0) entryTypeLabel = ' (TDS Reversal / CN)';
    } else if (log.debit > 0) {
      // TDS deducted through a separate debit entry (TDS Deduction tab)
      actualTdsHead = log.bankInfo?.utrReference || 'N/A';
      actualTdsRate = 'Manual Adj.';
      actualBaseAmount = 0;
      actualTdsAmount = log.debit || 0;
      const linkedBills = (log.allocations || []).map((a) => a.billId?.invoiceNo).filter(Boolean);
      entryTypeLabel = linkedBills.length
        ? ` (Separate TDS Adj. - ${linkedBills.join(', ')})`
        : ' (Separate TDS Adj.)';
    }

    worksheet.addRow({
      billDate: log.date
        ? `${String(new Date(log.date).getDate()).padStart(2, '0')}-${new Date(log.date).toLocaleString('en-US', { month: 'short' })}-${String(new Date(log.date).getFullYear()).slice(-2)}`
        : 'N/A',
      vendorName: (log.vendor?.companyName || 'Unknown Vendor') + entryTypeLabel,
      vendorPan: log.vendor?.panNumber || 'NOT PROVIDED',
      tdsHead: actualTdsHead,
      tdsRate: actualTdsRate,
      baseAmount: actualBaseAmount,
      tdsAmount: actualTdsAmount,
    });
  });

  worksheet.getColumn('baseAmount').numFmt = '₹#,##0.00';
  worksheet.getColumn('tdsAmount').numFmt = '₹#,##0.00';

  let fileNameSuffix = new Date().toISOString().split('T')[0]; // Default to today
  if (fromDate && toDate) fileNameSuffix = `${fromDate}_to_${toDate}`;
  else if (fromDate) fileNameSuffix = `From_${fromDate}`;
  else if (toDate) fileNameSuffix = `UpTo_${toDate}`;

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename=Vendor_TDS_Report_${fileNameSuffix}.xlsx`
  );

  await workbook.xlsx.write(res);
  res.end();
});

// ==========================================
// 📥 DOWNLOAD BULK UPLOAD TEMPLATE
// ==========================================
export const downloadBulkTemplate = catchAsync(async (req, res, next) => {
  const workbook = new excelJS.Workbook();
  const worksheet = workbook.addWorksheet('Bulk Bills');

  // Define strict columns
  worksheet.columns = [
    { header: 'Date (DD-MM-YYYY)', key: 'date', width: 25 },
    { header: 'Invoice Number', key: 'invoiceNo', width: 20 },
    { header: 'Description', key: 'description', width: 35 },
    { header: 'Base Amount', key: 'baseAmount', width: 15 },
    { header: 'Product Type', key: 'productType', width: 25 },
    { header: 'Logical Circuit ID', key: 'logicalCircuitId', width: 20 },
    { header: 'TDS Head', key: 'tdsHead', width: 20 },
    { header: 'TDS Percentage', key: 'tdsPercentage', width: 20 },
    { header: 'Remarks', key: 'remarks', width: 45 }
  ];

  // Style header
  worksheet.getRow(1).font = { bold: true };
  worksheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };

  for (let i = 2; i <= 1000; i++) {

    worksheet.getCell(`A${i}`).numFmt = 'dd-mm-yyyy';
    worksheet.getCell(`A${i}`).dataValidation = {
      type: 'date',
      operator: 'greaterThan',
      showErrorMessage: true,
      allowBlank: true,
      formulae: [new Date('2000-01-01')],
      errorStyle: 'error',
      errorTitle: 'Invalid Date',
      error: 'Please enter a valid date in DD-MM-YYYY format (e.g. 07-09-2026).',
      showInputMessage: true,
      promptTitle: 'Date Required',
      prompt: 'Enter the date as DD-MM-YYYY with a 4-digit year, e.g. 01-12-2026'
    };

    worksheet.getCell(`E${i}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"NLD,Enterprise ILL,Others"'],
      showErrorMessage: true,
      errorStyle: 'error',
      errorTitle: 'Invalid Product Type',
      error: 'Please select a valid Product Type from the dropdown list.'
    };

    worksheet.getCell(`G${i}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"194J,194I,194C,194H,Others"'],
      showErrorMessage: true,
      errorStyle: 'error',
      errorTitle: 'Invalid TDS Head',
      error: 'Please select a valid TDS Head from the dropdown list.'
    };
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename=Bulk_Bills_Template.xlsx');

  await workbook.xlsx.write(res);
  res.end();
});

// Excel cells arrive as display text: "-5,000", "(5,000)", "₹ 5,000" → number (NaN if not numeric)
const parseExcelAmount = (value) => {
  if (typeof value === 'number') return value;
  if (value === null || value === undefined) return NaN;
  let text = String(value).replace(/[,₹\s]/g, '');
  if (/^\(.*\)$/.test(text)) text = `-${text.slice(1, -1)}`;
  return text === '' ? NaN : Number(text);
};

// Bill dates must be DD-MM-YYYY with a 4-digit year. Anything else is rejected, never guessed:
// JavaScript reads "01-12-26" or "01/12/2026" month-first (12 Jan 2026), which put December bills in January.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MIN_BILL_YEAR = 2000;
const pad2 = (n) => String(n).padStart(2, '0');

const toValidDate = (year, month, day) => {
  const maxYear = new Date().getFullYear() + 1;
  if (year < MIN_BILL_YEAR || year > maxYear) return { error: `year must be between ${MIN_BILL_YEAR} and ${maxYear}` };
  if (month < 1 || month > 12) return { error: 'month must be 01-12' };
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return { error: `${MONTHS[month - 1]} ${year} has no day ${day}` };
  return { iso: `${year}-${pad2(month)}-${pad2(day)}`, label: `${pad2(day)} ${MONTHS[month - 1]} ${year}` };
};

// Upload input → { iso: 'YYYY-MM-DD', label: '01 Dec 2026' } or { error }
export const parseBillDate = (value) => {
  const text = value === null || value === undefined ? '' : String(value).trim();
  if (!text) return { error: 'Date is required (DD-MM-YYYY, e.g. 01-12-2026).' };

  const match = text.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!match) {
    let hint = 'use DD-MM-YYYY, e.g. 01-12-2026';
    if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2}$/.test(text)) hint = 'the year must have 4 digits, e.g. 01-12-2026 (not 01-12-26)';
    else if (/^\d{1,2}[/.]\d{1,2}[/.]\d{4}$/.test(text)) hint = 'use dashes, e.g. 01-12-2026';
    return { error: `Date "${text}" is not in DD-MM-YYYY format: ${hint}.` };
  }
  const result = toValidDate(Number(match[3]), Number(match[2]), Number(match[1]));
  return result.error ? { error: `Date "${text}" is not a real date: ${result.error}.` } : result;
};

// Commit receives the preview's ISO date back; check it again before saving
const parseIsoBillDate = (value) => {
  const match = typeof value === 'string' && value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { error: 'invalid date' };
  return toValidDate(Number(match[1]), Number(match[2]), Number(match[3]));
};

// Re-uploading a bill that the old upload saved with day and month swapped (01-12-26 → 12 Jan 2026)
// corrects its date instead of failing as a duplicate. Only when the saved date is exactly the
// day/month swap of the correct date in the same year, and the amount is the same.
const IST_OFFSET_MS = 330 * 60 * 1000;
const savedDateParts = (date) => {
  const d = new Date(new Date(date).getTime() + IST_OFFSET_MS); // calendar day as seen in India
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};
const savedDateLabel = (date) => {
  const p = savedDateParts(date);
  return `${pad2(p.d)} ${MONTHS[p.m - 1]} ${p.y}`;
};
export const isSwappedDate = (savedDate, correctIso) => {
  if (!savedDate || !correctIso) return false;
  const [y, m, d] = correctIso.split('-').map(Number);
  if (d === m) return false; // swapping changes nothing
  const saved = savedDateParts(savedDate);
  return saved.y === y && saved.m === d && saved.d === m;
};

// ==========================================
// 🔍 DRY RUN & VALIDATE BULK UPLOAD
// ==========================================
export const validateBulkUpload = catchAsync(async (req, res, next) => {
  const { vendorId, bills } = req.body;

  if (!vendorId || !Array.isArray(bills) || bills.length === 0) {
    return next(new AppError('Vendor ID and an array of bills are required.', 400));
  }

  const existingInvoices = await PurchaseLedger.find({ vendor: vendorId })
    .select('invoiceNo date credit')
    .lean();

  const existingInvoiceSet = new Set(
    existingInvoices.map(b => b.invoiceNo?.trim().toLowerCase())
  );
  const existingByInvoice = new Map();
  existingInvoices.forEach((b) => {
    const key = b.invoiceNo?.trim().toLowerCase();
    if (!key) return;
    if (!existingByInvoice.has(key)) existingByInvoice.set(key, []);
    existingByInvoice.get(key).push(b);
  });

  const currentUploadInvoiceSet = new Set();
  const validatedBills = [];
  let hasErrors = false;

  for (let i = 0; i < bills.length; i++) {
    const row = bills[i];
    let rowErrors = [];

    const parsedDate = parseBillDate(row.date);
    if (parsedDate.error) rowErrors.push(parsedDate.error);
    if (!row.invoiceNo) rowErrors.push("Invoice Number is required.");
    if (!row.description) rowErrors.push("Description is required.");
    // Negative amounts are credit notes; only empty, non-numeric or zero is invalid
    const parsedBase = parseExcelAmount(row.baseAmount);
    if (!parsedBase) {
      rowErrors.push("Valid non-zero Base Amount is required (use a negative amount for credit notes).");
    }

    const base = toWhole(parsedBase || 0);
    const total = toWhole(base * 1.18);
    const tdsPct = row.tdsPercentage ? Number(row.tdsPercentage) : 0;
    const tdsAmount = toWhole(base * (tdsPct / 100));
    const payable = toWhole(total - tdsAmount);

    let dateFix = null;
    const invTrimmed = row.invoiceNo ? row.invoiceNo.toString().trim().toLowerCase() : '';
    if (invTrimmed) {
      if (existingInvoiceSet.has(invTrimmed)) {
        const matches = existingByInvoice.get(invTrimmed) || [];
        const swapped = matches.length === 1 && !parsedDate.error && matches[0].credit === payable && isSwappedDate(matches[0].date, parsedDate.iso);
        if (swapped) {
          dateFix = { billId: matches[0]._id, fromLabel: savedDateLabel(matches[0].date) };
        } else {
          rowErrors.push(`Invoice "${row.invoiceNo}" already exists in the database.`);
        }
      }
      if (currentUploadInvoiceSet.has(invTrimmed)) {
        rowErrors.push(`Invoice "${row.invoiceNo}" is duplicated within this upload sheet.`);
      }
      currentUploadInvoiceSet.add(invTrimmed);
    }

    const previewRow = {
      originalRow: i + 1,
      date: parsedDate.iso || null,          // what will be saved (YYYY-MM-DD)
      dateLabel: parsedDate.label || null,   // shown in the preview, e.g. "01 Dec 2026"
      inputDate: row.date ?? null,           // as typed in the sheet
      // Already saved with day/month swapped: commit corrects that bill's date instead of adding a new one
      action: dateFix ? 'fix-date' : 'create',
      existingBillId: dateFix?.billId || null,
      existingDateLabel: dateFix?.fromLabel || null,
      invoiceNo: row.invoiceNo ? row.invoiceNo.toString().trim() : '',
      description: row.description || '',
      productType: row.productType || null,
      logicalCircuitId: row.logicalCircuitId ? String(row.logicalCircuitId).trim() : null,
      tdsHead: row.tdsHead || null,
      tdsPercentage: tdsPct,
      remarks: row.remarks ? String(row.remarks).trim() : null,
      baseAmount: base,
      totalAmount: total,
      tdsAmount: tdsAmount,
      payableAmount: payable,

      isValid: rowErrors.length === 0,
      errors: rowErrors
    };

    if (rowErrors.length > 0) hasErrors = true;
    validatedBills.push(previewRow);
  }

  res.status(200).json({
    status: 'success',
    data: {
      hasErrors,
      validatedBills
    }
  });
});

// ==========================================
// ✅ COMMIT BULK UPLOAD (FINAL SAVE)
// ==========================================
export const commitBulkUpload = catchAsync(async (req, res, next) => {
  const { vendorId, bills } = req.body;

  if (!vendorId || !Array.isArray(bills) || bills.length === 0) {
    return next(new AppError('Vendor ID and a validated array of bills are required.', 400));
  }

  // Re-check every row before anything is saved; one bad row blocks the whole upload
  const problems = [];
  bills.forEach((bill, i) => {
    const rowNo = bill.originalRow || i + 1;
    if (bill.isValid === false) problems.push(`Row ${rowNo}: has validation errors`);
    if (parseIsoBillDate(bill.date).error) problems.push(`Row ${rowNo}: invalid date "${bill.date}"`);
    if (!bill.invoiceNo || !bill.description) problems.push(`Row ${rowNo}: invoice number and description are required`);
    if (!parseExcelAmount(bill.baseAmount)) problems.push(`Row ${rowNo}: base amount must be non-zero`);
  });

  // Date corrections: the saved bill must still be this vendor's, same invoice and amount, date swapped
  const dateFixRows = bills.filter((b) => b.action === 'fix-date');
  const createRows = bills.filter((b) => b.action !== 'fix-date');
  const fixIds = dateFixRows.map((b) => b.existingBillId).filter((id) => mongoose.isValidObjectId(id));
  const billsToFix = new Map((await PurchaseLedger.find({ _id: { $in: fixIds }, vendor: vendorId }).select('invoiceNo date credit').lean())
    .map((b) => [String(b._id), b]));
  dateFixRows.forEach((row, i) => {
    const rowNo = row.originalRow || i + 1;
    const saved = billsToFix.get(String(row.existingBillId));
    const ok = saved
      && saved.invoiceNo?.trim().toLowerCase() === String(row.invoiceNo).trim().toLowerCase()
      && saved.credit === row.payableAmount
      && isSwappedDate(saved.date, row.date);
    if (!ok) problems.push(`Row ${rowNo}: bill "${row.invoiceNo}" can no longer be date-corrected, upload the file again`);
  });

  // New bills must not already exist (the preview may be stale)
  const existingKeys = new Set((await PurchaseLedger.find({ vendor: vendorId }).select('invoiceNo').lean())
    .map((b) => b.invoiceNo?.trim().toLowerCase()));
  createRows.forEach((row, i) => {
    if (existingKeys.has(String(row.invoiceNo).trim().toLowerCase())) {
      problems.push(`Row ${row.originalRow || i + 1}: invoice "${row.invoiceNo}" already exists`);
    }
  });

  if (problems.length > 0) {
    return next(new AppError(`Nothing was saved. Fix these rows and upload again: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? ` (+${problems.length - 5} more)` : ''}`, 400));
  }

  // updateOne bumps updatedAt, so the sync API passes the corrected date on
  let datesFixed = 0;
  for (const row of dateFixRows) {
    const saved = billsToFix.get(String(row.existingBillId));
    const res = await PurchaseLedger.updateOne({ _id: saved._id, date: saved.date }, { $set: { date: new Date(row.date) } });
    datesFixed += res.modifiedCount;
  }

  const preparedDocs = createRows.map((bill) => ({
    vendor: vendorId,
    date: new Date(bill.date), // YYYY-MM-DD → midnight UTC, same as the single-entry form
    invoiceNo: bill.invoiceNo,
    description: bill.description,
    productType: bill.productType || null,
    logicalCircuitId: bill.logicalCircuitId || null,
    remarks: bill.remarks || null,

    baseAmount: bill.baseAmount,
    totalAmount: bill.totalAmount,
    tdsHead: bill.tdsHead || null,
    tdsPercentage: bill.tdsPercentage || 0,
    tdsAmount: bill.tdsAmount,
    payableAmount: bill.payableAmount,

    credit: bill.payableAmount,
    balanceDue: bill.payableAmount,
    debit: 0,

    status: 'approved',
    addedBy: req.user.id,
    isUsingAdvance: false,
    unallocatedAmount: 0
  }));

  const insertedDocs = preparedDocs.length ? await PurchaseLedger.insertMany(preparedDocs) : [];

  res.status(201).json({
    status: 'success',
    data: {
      insertedCount: insertedDocs.length,
      datesFixed
    }
  });
});