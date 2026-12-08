// The four Meta-approved WhatsApp templates (WhatsApp Manager → Message
// templates, category Utility, language English, header = Document/PDF).
// `body` must stay word-for-word identical to the approved template: it is
// what the app shows as the preview, and the copy pasted into Meta when a
// template is (re)created. Template names that were deleted in Meta can't be
// reused for 4 weeks, so a reworded template needs a new name here.
//
// Variables can't contain line breaks (Meta rejects them), so multi-row data
// such as the invoice list goes into one variable separated by "▪️".

const SIGNATURE = 'Sincerely,\nFirst Care Consultancy\n📞 9376467973';

const TEMPLATES = {
  reminder: {
    name: 'fcc_payment_reminder',
    label: 'Payment Reminder',
    body: `Dear {{1}} Team,

This is a gentle reminder that the following invoices are still pending payment:

{{2}}

Total Outstanding: Rs {{3}}

We request you to kindly process the payment at your earliest convenience.

If payment has already been made, please share the Transaction ID / UTR number or a screenshot of the receipt so we can update our ledger right away.

Thank you for your continued support.

${SIGNATURE}`,
    sample: ['City Hospital', '▪️ 26/0041 | 01/08/2026 | Rs 7,000.00   ▪️ 26/0042 | 01/09/2026 | Rs 15,000.00', '22,000.00'],
  },

  invoice: {
    name: 'fcc_invoice_generated',
    label: 'Invoice Generated',
    body: `Dear {{1}} Team,

Greetings from First Care Consultancy.

Please find attached the invoice for our services.

📄 Invoice No: {{2}}
📅 Invoice Date: {{3}}
💰 Amount: Rs {{4}}
⏳ Due Date: {{5}}

Kindly process the payment by the due date. Once paid, please share the Transaction ID / UTR number for our records.

For any queries, feel free to contact us.

Thank you for your trust in us.

${SIGNATURE}`,
    sample: ['City Hospital', '26/0042', '01/09/2026', '15,000.00', '15/09/2026'],
  },

  settlement: {
    name: 'fcc_claim_settlement',
    label: 'Settlement Letter',
    body: `Dear {{1}} Team,

We are pleased to inform you that the following claim has been settled by the insurance company/TPA.

📌 Patient Name: {{2}}
📌 Claim No.: {{3}}
📌 Insurance Company / TPA: {{4}}
📌 Date of Settlement: {{5}}

💰 Settlement Details
* Final Approved Amount: Rs {{6}}
* Settlement Amount: Rs {{7}} ({{8}})
* Settlement Deduction: Rs {{9}}
* MOU Discount on Settlement: Rs {{10}}
* TDS: Rs {{11}}
* Bank Transfer Amount: Rs {{12}} ({{13}})
* NEFT / UTR No.: {{14}}

The official settlement letter is attached to this message for your reference and records.

Please confirm once the amount is received in your account. If you notice any difference or have any questions, let us know and we will follow up immediately.

Thank you for giving us the opportunity to assist you.

${SIGNATURE}`,
    sample: [
      'City Hospital', 'Ramesh Patel', 'CCN123456', 'Star Health / Medi Assist', '05/12/2026',
      '50,000.00', '48,000.00', 'Forty Eight Thousand Rupees only', '2,000.00', '1,000.00',
      '4,700.00', '42,300.00', 'Forty Two Thousand Three Hundred Rupees only', 'SBIN426339876543',
    ],
  },

  report: {
    name: 'fcc_settlement_report',
    label: 'Monthly Settlement Report',
    body: `Dear {{1}} Team,

Please find below the claim settlement report for the period {{2}} to {{3}}.

📊 Settlement Summary
* Total Claims Submitted: {{4}}
* Claims Settled: {{5}}
* Claims Pending: {{6}}
* Claims Rejected / Queried: {{7}}

💰 Amounts
* Total Claimed Amount: Rs {{8}}
* Total Settled Amount: Rs {{9}}
* Deductions / Disallowances: Rs {{10}}
* Pending Amount: Rs {{11}}

📎 The detailed claim-wise report is attached (PDF).

Please review it and let us know if you need clarification on any claim. We will keep following up on the pending ones.

${SIGNATURE}`,
    sample: ['City Hospital', '01/11/2026', '30/11/2026', '12', '8', '3', '1', '6,40,000.00', '4,85,000.00', '35,000.00', '1,20,000.00'],
  },
};

// The text the recipient will read, for the in-app preview.
const renderBody = (kind, params) =>
  TEMPLATES[kind].body.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? `{{${n}}}`);

module.exports = { TEMPLATES, renderBody };
