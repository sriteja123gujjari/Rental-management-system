import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Shop, RentRecord, Expense, MonthlyDataSummary } from '../types';
import { formatCurrency } from '../utils/format';

const escapeHtml = (str: string) =>
  str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const generateAndSharePDF = async (
  shops: Shop[],
  records: RentRecord[],
  expenses: Expense[],
  currentMonth: string,
  monthlyData: MonthlyDataSummary,
  familyId: string = 'Gujjari'
) => {
  const [year, month] = currentMonth.split('-');
  const monthName = new Date(Number(year), Number(month) - 1).toLocaleString('default', {
    month: 'long',
  });
  const today = new Date();
  const dateStr = `${today.getDate()}/${today.getMonth() + 1}/${today.getFullYear()}`;

  const settlementRows = monthlyData.transactions
    .map(
      (t, idx) => `
      <tr class="${idx % 2 === 1 ? 'striped' : ''}">
        <td>${escapeHtml(t.from)}</td>
        <td>pays</td>
        <td>${escapeHtml(t.to)}</td>
        <td>Rs. ${formatCurrency(t.amount)}</td>
      </tr>`
    )
    .join('');

  const shopRows = shops
    .map((shop) => {
      const rec = records.find((r) => r.shop_id === shop.id);
      const isPaid = rec?.status === 'Paid';
      const statusText = isPaid ? `Paid (${escapeHtml(rec?.collected_by || '')})` : 'Unpaid';
      const statusColor = isPaid ? '#22c55e' : '#ef4444';
      return `
      <tr>
        <td>${escapeHtml(shop.name)}</td>
        <td>Rs. ${formatCurrency(shop.base_rent)}</td>
        <td style="color: ${statusColor}; font-weight: 700;">${statusText}</td>
        <td>Rs. ${formatCurrency(rec?.amount_paid || 0)}</td>
      </tr>`;
    })
    .join('');

  const expenseRows = expenses
    .map((exp, idx) => {
      const dateVal = exp.created_at || exp.date || new Date().toISOString();
      return `
      <tr class="${idx % 2 === 1 ? 'striped' : ''}">
        <td>${escapeHtml(exp.description)}</td>
        <td>${escapeHtml(exp.paid_by)}</td>
        <td>${new Date(dateVal).toLocaleDateString('en-IN')}</td>
        <td>Rs. ${formatCurrency(exp.amount)}</td>
      </tr>`;
    })
    .join('');

  const html = `
  <!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        body { font-family: Helvetica, Arial, sans-serif; margin: 0; padding: 24px; color: #1e293b; }
        .header {
          background: #f8fafc;
          padding: 18px 20px;
          border-radius: 10px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
        }
        .header h1 { margin: 0; font-size: 18px; color: #1e293b; }
        .header span { font-size: 12px; color: #475569; font-weight: 600; }
        .cards { display: flex; gap: 14px; margin-bottom: 24px; }
        .card {
          flex: 1;
          padding: 12px 14px;
          border-radius: 8px;
          color: #ffffff;
        }
        .card-label { font-size: 10px; font-weight: 700; opacity: 0.9; margin-bottom: 6px; }
        .card-value { font-size: 15px; font-weight: 800; }
        .green { background: #22c55e; }
        .red { background: #ef4444; }
        .blue { background: #3b82f6; }
        h2 { font-size: 13px; color: #1e293b; margin: 20px 0 8px 0; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 16px; }
        th { text-align: left; color: #ffffff; padding: 8px 10px; font-weight: 700; }
        td { padding: 8px 10px; border: 1px solid #e2e8f0; font-weight: 600; }
        tr.striped td { background: #f8fafc; }
        .th-blue { background: #3b82f6; }
        .th-slate { background: #475569; }
        .th-red { background: #ef4444; }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>${escapeHtml(familyId)}'s Rent Report: ${monthName} ${year}</h1>
        <span>Date: ${dateStr}</span>
      </div>

      <div class="cards">
        <div class="card green">
          <div class="card-label">RECEIVED</div>
          <div class="card-value">Rs. ${formatCurrency(monthlyData.received)}</div>
        </div>
        <div class="card red">
          <div class="card-label">EXPENSES</div>
          <div class="card-value">Rs. ${formatCurrency(monthlyData.totalExpenses)}</div>
        </div>
        <div class="card blue">
          <div class="card-label">TARGET SPLIT</div>
          <div class="card-value">Rs. ${formatCurrency(monthlyData.split)}</div>
        </div>
      </div>

      ${
        monthlyData.transactions.length > 0
          ? `
        <h2>Settlement Plan</h2>
        <table>
          <thead>
            <tr>
              <th class="th-blue">From</th>
              <th class="th-blue">Action</th>
              <th class="th-blue">To</th>
              <th class="th-blue">Amount</th>
            </tr>
          </thead>
          <tbody>${settlementRows}</tbody>
        </table>
      `
          : ''
      }

      <h2>Shop Payment Details</h2>
      <table>
        <thead>
          <tr>
            <th class="th-slate">Shop Name</th>
            <th class="th-slate">Base Rent</th>
            <th class="th-slate">Status</th>
            <th class="th-slate">Paid Amount</th>
          </tr>
        </thead>
        <tbody>${shopRows}</tbody>
      </table>

      ${
        expenses.length > 0
          ? `
        <h2>Monthly Expenditures</h2>
        <table>
          <thead>
            <tr>
              <th class="th-red">Description</th>
              <th class="th-red">Paid By</th>
              <th class="th-red">Date</th>
              <th class="th-red">Amount</th>
            </tr>
          </thead>
          <tbody>${expenseRows}</tbody>
        </table>
      `
          : ''
      }
    </body>
  </html>
  `;

  const { uri } = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: `${familyId}'s Rent Report (${currentMonth})`,
      UTI: 'com.adobe.pdf',
    });
  }
  return uri;
};

