const test = require('node:test');
const assert = require('node:assert/strict');

const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');
const reports = require('../lib/reports');

test('CURRENT BEHAVIOUR: correct invoice total and GST match the billed ledger', () => {
  const items = [{ id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 640, qty: 1 }];
  const ledger = pricing.computeTotals(items, 'WELCOME');
  const order = {
    id: 1,
    items,
    coupon: 'WELCOME',
    subtotal: ledger.subtotal,
    discount: ledger.discount,
    tax: ledger.tax,
    total: ledger.total
  };
  const billedInvoice = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    { subtotal: ledger.subtotal, discount: ledger.discount, tax: ledger.tax, total: ledger.total },
    { subtotal: 640, discount: 32, tax: 30.4, total: 638.4 }
  );
  assert.deepEqual(
    { subtotal: billedInvoice.subtotal, discount: billedInvoice.discount, tax: billedInvoice.tax, total: billedInvoice.total },
    { subtotal: ledger.subtotal, discount: ledger.discount, tax: ledger.tax, total: ledger.total }
  );
});

test('CURRENT BEHAVIOUR: invoice uses configured HSN slab when line has no gstRate', () => {
  const figures = invoice.computeInvoiceFigures({
    items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }],
    coupon: ''
  });

  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.tax, 5);
  assert.equal(figures.total, 105);
});

test('CURRENT BEHAVIOUR: invoice uses an explicit gstRate as a percentage', () => {
  const figures = invoice.computeInvoiceFigures({
    items: [{ name: 'Rice', hsn: '1006', gstRate: 5, price: 100, qty: 1 }],
    coupon: ''
  });

  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.tax, 5);
  assert.equal(figures.total, 105);
});

test('CURRENT BEHAVIOUR: invoice normalizes coupon codes and applies configured discount caps', () => {
  const items = [{ name: 'Sale', price: 10000, qty: 1 }];
  const upper = invoice.computeInvoiceFigures({ items, coupon: 'SAVE10' });
  const lower = invoice.computeInvoiceFigures({ items, coupon: 'save10' });

  assert.equal(upper.discount, 150);
  assert.equal(lower.discount, 150);
});

test('CURRENT BEHAVIOUR: invoice CGST and SGST split its unrounded tax independently of ledger totals', () => {
  const figures = invoice.computeInvoiceFigures({
    items: [{ name: 'Tea', price: 1, qty: 1, gstRate: 5 }],
    coupon: ''
  });

  assert.deepEqual({ tax: figures.tax, cgst: figures.cgst, sgst: figures.sgst }, {
    tax: 0.05,
    cgst: 0.03,
    sgst: 0.02
  });
});

test('CURRENT BEHAVIOUR: reconciliation matches invoice and ledger, skipping cancelled orders', () => {
  const db = {
    products: [],
    customers: [],
    orders: [
      {
        id: 10,
        date: '01/01/2022',
        customer: 'Walk-in',
        coupon: '',
        status: 'completed',
        items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }],
        subtotal: 100,
        discount: 0,
        tax: 5,
        total: 105
      },
      {
        id: 11,
        status: 'cancelled',
        items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }],
        subtotal: 100,
        discount: 0,
        tax: 5,
        total: 105
      }
    ]
  };

  const result = reports.getGstReconciliation(db);
  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.deepEqual(
    { ledgerTax: result.rows[0].ledgerTax, invoiceTax: result.rows[0].invoiceTax, delta: result.rows[0].delta },
    { ledgerTax: 5, invoiceTax: 5, delta: 0 }
  );
});

