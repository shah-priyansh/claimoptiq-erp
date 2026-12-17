import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { AuthProvider } from './context/AuthContext';
import { ConfirmProvider } from './context/ConfirmContext';
import Layout from './components/layout/Layout';
import ProtectedRoute from './components/layout/ProtectedRoute';
import Login from './pages/auth/Login';
import ForgotPassword from './pages/auth/ForgotPassword';
import ResetPassword from './pages/auth/ResetPassword';
import PrivacyPolicy from './pages/legal/PrivacyPolicy';
import TermsConditions from './pages/legal/TermsConditions';
import Dashboard from './pages/dashboard/Dashboard';
import HospitalList from './pages/hospitals/HospitalList';
import HospitalForm from './pages/hospitals/HospitalForm';
import ProposalBuilder from './pages/proposals/ProposalBuilder';
import InsuranceList from './pages/insurance/InsuranceList';
import TPAList from './pages/tpa/TPAList';
import ReferenceList from './pages/references/ReferenceList';
import InvoiceList from './pages/invoices/InvoiceList';
import InvoiceWizard from './pages/invoices/InvoiceWizard';
import BulkInvoiceWizard from './pages/invoices/BulkInvoiceWizard';
import InvoiceDetail from './pages/invoices/InvoiceDetail';
import TdsRateList from './pages/tds/TdsRateList';
import ExpenseList from './pages/expenses/ExpenseList';
import ExpenseCategoryList from './pages/expenses/ExpenseCategoryList';
import CashBankList from './pages/cashbank/CashBankList';
import BankAccountsPage from './pages/bankaccounts/BankAccountsPage';
import PartiesPage from './pages/parties/PartiesPage';
import ChartOfAccounts from './pages/accounts/ChartOfAccounts';
import AccountEntryList from './pages/accountentries/AccountEntryList';
import LoansPage from './pages/loans/LoansPage';
import LoanDetail from './pages/loans/LoanDetail';
import UserList from './pages/users/UserList';
import ClaimList from './pages/claims/ClaimList';
import ClaimForm from './pages/claims/ClaimForm';
import ClaimDetail from './pages/claims/ClaimDetail';
import HospitalFinalBillList from './pages/claims/HospitalFinalBillList';
import Reports from './pages/reports/Reports';
import ReportsHub from './pages/reports/ReportsHub';
import SalesReport from './pages/reports/SalesReport';
import ExpensesReport from './pages/reports/ExpensesReport';
import ProfitReport from './pages/reports/ProfitReport';
import ReferencesReport from './pages/reports/ReferencesReport';
import CashBankReport from './pages/reports/CashBankReport';
import BalanceSheetReport from './pages/reports/BalanceSheetReport';
import TaxesReport from './pages/reports/TaxesReport';
import RoleList from './pages/roles/RoleList';
import RoleForm from './pages/roles/RoleForm';
import ClaimStatusMaster from './pages/claimstatus/ClaimStatusMaster';
import ClaimDocumentTypeMaster from './pages/claimdocumenttypes/ClaimDocumentTypeMaster';
import BillingServiceNameList from './pages/billingservicenames/BillingServiceNameList';
import DocumentUpload from './pages/documents/DocumentUpload';
import DocumentInbox from './pages/documents/DocumentInbox';
import StaffModule from './pages/staff/StaffModule';
import SiteSettings from './pages/settings/SiteSettings';
import DirectPatientBillingServices from './pages/settings/DirectPatientBillingServices';
import BackupSettings from './pages/backup/BackupSettings';
import Profile from './pages/profile/Profile';

const ClaimEditRedirect = () => {
  const { id } = useParams();
  return <Navigate to={`/claims/${id}?tab=admission`} replace />;
};

function App() {
  return (
    <AuthProvider>
      <ConfirmProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/terms-and-conditions" element={<TermsConditions />} />
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<ProtectedRoute module="dashboard"><Dashboard /></ProtectedRoute>} />
            <Route path="/hospitals" element={<ProtectedRoute module="hospitals" requireManage><HospitalList /></ProtectedRoute>} />
            <Route path="/hospitals/new" element={<ProtectedRoute module="hospitals" requireManage><HospitalForm /></ProtectedRoute>} />
            <Route path="/hospitals/:id" element={<ProtectedRoute module="hospitals" requireManage><HospitalForm /></ProtectedRoute>} />
            <Route path="/hospitals/:id/edit" element={<ProtectedRoute module="hospitals" requireManage><HospitalForm /></ProtectedRoute>} />
            <Route path="/hospitals/:id/proposal" element={<ProtectedRoute module="hospitals" requireManage internalOnly><ProposalBuilder /></ProtectedRoute>} />
            <Route path="/proposals" element={<ProtectedRoute module="hospitals" requireManage internalOnly><ProposalBuilder /></ProtectedRoute>} />
            <Route path="/insurance" element={<ProtectedRoute module="insurance" requireManage><InsuranceList /></ProtectedRoute>} />
            <Route path="/tpa" element={<ProtectedRoute module="tpa" requireManage><TPAList /></ProtectedRoute>} />
            <Route path="/references" element={<ProtectedRoute module="references" requireManage><ReferenceList /></ProtectedRoute>} />
            <Route path="/parties" element={<ProtectedRoute module="parties"><PartiesPage /></ProtectedRoute>} />
            <Route path="/users" element={<ProtectedRoute module="users" requireManage><UserList /></ProtectedRoute>} />
            <Route path="/claims" element={<ProtectedRoute module="claims"><ClaimList /></ProtectedRoute>} />
            <Route path="/claims/new" element={<ProtectedRoute module="claims"><ClaimForm /></ProtectedRoute>} />
            <Route path="/claims/:id/edit" element={<ProtectedRoute module="claims"><ClaimEditRedirect /></ProtectedRoute>} />
            <Route path="/claims/:id" element={<ProtectedRoute module="claims"><ClaimDetail /></ProtectedRoute>} />
            <Route path="/hospital-final-bills" element={<ProtectedRoute module="hospital_final_bills"><HospitalFinalBillList /></ProtectedRoute>} />
            <Route path="/roles" element={<ProtectedRoute module="roles" requireManage><RoleList /></ProtectedRoute>} />
            <Route path="/roles/new" element={<ProtectedRoute module="roles" requireManage><RoleForm /></ProtectedRoute>} />
            <Route path="/roles/:id/edit" element={<ProtectedRoute module="roles" requireManage><RoleForm /></ProtectedRoute>} />
            <Route path="/invoices" element={<ProtectedRoute module="invoices"><InvoiceList /></ProtectedRoute>} />
            <Route path="/invoices/new" element={<ProtectedRoute module="invoices" requireManage><InvoiceWizard /></ProtectedRoute>} />
            <Route path="/invoices/bulk/new" element={<ProtectedRoute module="invoices" requireManage><BulkInvoiceWizard /></ProtectedRoute>} />
            <Route path="/invoices/:id" element={<ProtectedRoute module="invoices"><InvoiceDetail /></ProtectedRoute>} />
            <Route path="/tds-rates" element={<ProtectedRoute module="tds_rates" requireManage><TdsRateList /></ProtectedRoute>} />
            <Route path="/expenses" element={<ProtectedRoute module="expenses"><ExpenseList /></ProtectedRoute>} />
            <Route path="/expense-categories" element={<ProtectedRoute module="expense_categories" requireManage><ExpenseCategoryList /></ProtectedRoute>} />
            <Route path="/cash-bank" element={<ProtectedRoute module="cash_bank"><CashBankList /></ProtectedRoute>} />
            <Route path="/bank-accounts" element={<ProtectedRoute module="cash_bank"><BankAccountsPage /></ProtectedRoute>} />
            <Route path="/account-entries" element={<ProtectedRoute module="account_entries"><AccountEntryList /></ProtectedRoute>} />
            <Route path="/chart-of-accounts" element={<ProtectedRoute module="chart_of_accounts"><ChartOfAccounts /></ProtectedRoute>} />
            <Route path="/loans" element={<ProtectedRoute module="loans"><LoansPage /></ProtectedRoute>} />
            <Route path="/loans/:id" element={<ProtectedRoute module="loans"><LoanDetail /></ProtectedRoute>} />
            <Route path="/reports" element={<ProtectedRoute module="reports"><ReportsHub /></ProtectedRoute>} />
            <Route path="/reports/claims" element={<ProtectedRoute module="reports" internalOnly><Reports /></ProtectedRoute>} />
            <Route path="/reports/claim-settlement" element={<ProtectedRoute module="reports"><Reports settlement /></ProtectedRoute>} />
            <Route path="/reports/sales" element={<ProtectedRoute module="reports" internalOnly><SalesReport /></ProtectedRoute>} />
            <Route path="/reports/expenses" element={<ProtectedRoute module="reports" internalOnly><ExpensesReport /></ProtectedRoute>} />
            <Route path="/reports/profit" element={<ProtectedRoute module="reports" internalOnly><ProfitReport /></ProtectedRoute>} />
            <Route path="/reports/references" element={<ProtectedRoute module="reports" internalOnly><ReferencesReport /></ProtectedRoute>} />
            <Route path="/reports/cash-bank" element={<ProtectedRoute module="reports" internalOnly><CashBankReport /></ProtectedRoute>} />
            <Route path="/reports/balance-sheet" element={<ProtectedRoute module="reports" internalOnly><BalanceSheetReport /></ProtectedRoute>} />
            <Route path="/reports/taxes" element={<ProtectedRoute module="reports" internalOnly><TaxesReport /></ProtectedRoute>} />
            <Route path="/claim-statuses" element={<ProtectedRoute module="claim_statuses" requireManage><ClaimStatusMaster /></ProtectedRoute>} />
            <Route path="/claim-document-types" element={<ProtectedRoute module="claim_document_types" requireManage><ClaimDocumentTypeMaster /></ProtectedRoute>} />
            <Route path="/billing-service-names" element={<ProtectedRoute module="billing_service_names" requireManage><BillingServiceNameList /></ProtectedRoute>} />
            <Route path="/documents/upload" element={<ProtectedRoute module="document_submissions" requireHospital><DocumentUpload /></ProtectedRoute>} />
            <Route path="/documents/inbox" element={<ProtectedRoute module="document_submissions"><DocumentInbox /></ProtectedRoute>} />
            <Route path="/staff" element={<ProtectedRoute module="staff"><StaffModule /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute superAdminOnly><SiteSettings /></ProtectedRoute>} />
            <Route path="/settings/direct-patient-billing" element={<ProtectedRoute module="invoices" requireManage><DirectPatientBillingServices /></ProtectedRoute>} />
            <Route path="/backup" element={<ProtectedRoute module="backup" requireManage><BackupSettings /></ProtectedRoute>} />
            <Route path="/profile" element={<Profile />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Router>
      <ToastContainer position="top-right" autoClose={3000} hideProgressBar={false}
        newestOnTop closeOnClick rtl={false} pauseOnFocusLoss={false} draggable pauseOnHover={false}
        theme="light" />
      </ConfirmProvider>
    </AuthProvider>
  );
}

export default App;
