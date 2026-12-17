const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
require('dotenv').config();

const prisma = require('./config/prisma');

const app = express();

app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:3002',
    'http://localhost:3003',
    'https://claimoptiq.com',
	  'https://erp.claimoptiq.com',
    'https://claimoptiq-erp.vercel.app',
    /\.vercel\.app$/
  ],
  credentials: true
}));
// Keep the raw bytes so the WhatsApp webhook can verify Meta's HMAC signature.
app.use(express.json({ limit: '10mb', verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/hospitals', require('./routes/hospitalRoutes'));
app.use('/api/proposals', require('./routes/proposalRoutes'));
app.use('/api/insurance', require('./routes/insuranceRoutes'));
app.use('/api/tpa', require('./routes/tpaRoutes'));
app.use('/api/billing-service-names', require('./routes/billingServiceNameRoutes'));
app.use('/api/direct-patient-billing-services', require('./routes/directPatientBillingServiceRoutes'));
app.use('/api/references', require('./routes/referenceRoutes'));
app.use('/api/parties', require('./routes/partyRoutes'));
app.use('/api/invoices', require('./routes/invoiceRoutes'));
app.use('/api/tds-rates', require('./routes/tdsRateRoutes'));
app.use('/api/expense-categories', require('./routes/expenseCategoryRoutes'));
app.use('/api/expenses', require('./routes/expenseRoutes'));
app.use('/api/cash-bank', require('./routes/cashBankRoutes'));
app.use('/api/account-entries', require('./routes/accountEntryRoutes'));
app.use('/api/accounts', require('./routes/accountRoutes'));
app.use('/api/reports', require('./routes/reportsRoutes'));
app.use('/api/claims', require('./routes/claimRoutes'));
app.use('/api/roles', require('./routes/roleRoutes'));
app.use('/api/claim-statuses', require('./routes/claimStatusRoutes'));
app.use('/api/claim-document-types', require('./routes/claimDocumentTypeRoutes'));
app.use('/api/document-submissions', require('./routes/documentSubmissionRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/staff', require('./routes/staffRoutes'));
app.use('/api/settings', require('./routes/siteSettingRoutes'));
app.use('/api/bank-accounts', require('./routes/bankAccountRoutes'));
app.use('/api/backup', require('./routes/backupRoutes'));
app.use('/api/journal-entries', require('./routes/journalEntryRoutes'));
app.use('/api/loans', require('./routes/loanRoutes'));
app.use('/api/whatsapp', require('./routes/whatsappRoutes'));

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'ClaimOptiq API is running' });
});


app.use((err, req, res, next) => {
  console.error(err.stack);
  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? `File "${err.field || 'upload'}" exceeds the 50MB size limit`
      : err.message;
    return res.status(status).json({ message, code: err.code });
  }
  res.status(500).json({ message: 'Something went wrong', error: err.message });
});

const PORT = process.env.PORT || 5001;

async function main() {
  await prisma.$connect();
  console.log('PostgreSQL connected via Prisma');
  app.listen(PORT, () => {
    console.log(`ClaimOptiq Server running on port ${PORT}`);
  });
  // Warmup ping — issues a trivial query so Neon's serverless compute is
  // already awake before the first user request. Without this, a login into
  // an idle Neon instance eats the cold-start latency (~1–2s) inside the
  // authenticate call. Fire-and-forget; the ping isn't allowed to block or
  // fail startup.
  prisma.$queryRaw`SELECT 1`.catch(() => {});
  // Ambient keep-alive so the pool stays warm during quiet hours. The
  // interval is 4 minutes — comfortably under Neon's default auto-suspend
  // window — and every tick just runs `SELECT 1` on the pool.
  setInterval(() => {
    prisma.$queryRaw`SELECT 1`.catch(() => {});
  }, 4 * 60 * 1000).unref();
  // Scheduled WhatsApp payment reminders (Settings → Payment Reminder).
  try { require('./services/autoReminder').init(); } catch (err) {
    console.warn('[wa-reminder] scheduler init failed:', err.message);
  }
  // Backup scheduler: clear stale runs + arm cron (non-fatal if it fails).
  require('./services/backupScheduler').init().catch((err) => {
    console.warn('[backup] scheduler init failed:', err.message);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
