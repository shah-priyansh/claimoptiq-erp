import React, { useState, useEffect, useMemo } from 'react';
import Loader from '../../components/ui/Loader';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { getTPAAPI, createTPAAPI, updateTPAAPI, deleteTPAAPI, importTPAAPI, getClaimStatusesAPI, bulkTPAStatusAutomationAPI, mergeTPAAPI } from '../../services/api';
import { useConfirm } from '../../context/ConfirmContext';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'react-toastify';
import { HiOutlinePlus, HiOutlinePencil, HiOutlineTrash, HiOutlineUpload, HiOutlineLightningBolt, HiOutlineX, HiOutlineSwitchHorizontal, HiOutlineDocumentText } from 'react-icons/hi';
import MasterContactFormModal from '../../components/common/MasterContactFormModal';
import BulkStatusAutomationModal from '../../components/common/BulkStatusAutomationModal';
import StatusAutomationBadges from '../../components/common/StatusAutomationBadges';
import MasterImportModal from '../../components/master/MasterImportModal';
import PaginationBar from '../../components/ui/PaginationBar';
import { PreAuthFormBadge, PreAuthFormModal } from '../../components/common/PreAuthFormManager';

const TPA_IMPORT_CONFIG = {
  title: 'Import TPAs',
  entityLabel: 'TPA',
  templateName: 'tpa-import-template.xlsx',
  columns: [
    { key: 'name',          label: 'Name *',          width: 36, required: true, note: 'TPA name (required)' },
    { key: 'contactPerson', label: 'Contact Person',  width: 22 },
    { key: 'mobile',        label: 'Mobile',          width: 14 },
    { key: 'email',         label: 'Email',           width: 26 },
    { key: 'address',       label: 'Address',         width: 30 },
    { key: 'statusAutomation', label: 'Status Automation', width: 44, note: 'Optional. Auto-set status on Discharge Approved. Format: cashless:claim_online_submitted | reimbursement,grievance:file_pending' },
  ],
  sampleRow1: { name: 'Health India TPA Services Pvt Ltd', contactPerson: 'Amit Shah', mobile: '9876543210', email: 'support@healthindia.in', address: 'Mumbai', statusAutomation: 'cashless:claim_online_submitted | reimbursement:file_pending' },
  sampleRow2: { name: 'MD India Healthcare TPA Services Pvt Ltd', contactPerson: '', mobile: '', email: '', address: '', statusAutomation: '' },
  uploadAPI:  importTPAAPI,
};

const TPAList = () => {
  const confirm = useConfirm();
  const { can } = useAuth();
  const canCreate = can('tpa', 'create');
  const canEdit = can('tpa', 'edit');
  const canDelete = can('tpa', 'delete');

  const [items, setItems] = useState([]);
  const [claimStatuses, setClaimStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState({ open: false, item: null });
  const [importOpen, setImportOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  // Merge-duplicates modal: keep `mergeKeep`, remove (merge away) `mergeRemove`.
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeKeep, setMergeKeep] = useState('');
  const [mergeRemove, setMergeRemove] = useState('');
  const [merging, setMerging] = useState(false);
  // TPA whose cashless pre-auth form is being viewed / managed.
  const [formItem, setFormItem] = useState(null);

  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, pages);
  const visibleItems = useMemo(
    () => items.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [items, currentPage, pageSize],
  );

  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);

  const fetchItems = async () => {
    try {
      const { data } = await getTPAAPI();
      setItems(data);
    } catch { toast.error('Failed to fetch'); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchItems(); }, []);

  useEffect(() => {
    getClaimStatusesAPI()
      .then(({ data }) => setClaimStatuses((data || []).filter(s => s.isActive)))
      .catch(() => setClaimStatuses([]));
  }, []);

  const handleSave = async (form) => {
    try {
      if (modal.item) {
        await updateTPAAPI(modal.item._id, form);
        toast.success('TPA updated');
      } else {
        await createTPAAPI(form);
        toast.success('TPA added');
      }
      setModal({ open: false, item: null });
      fetchItems();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save');
      throw error;
    }
  };

  const closeMerge = () => { setMergeOpen(false); setMergeKeep(''); setMergeRemove(''); };
  const handleMerge = async () => {
    if (!mergeKeep || !mergeRemove) { toast.error('Pick both TPAs'); return; }
    if (mergeKeep === mergeRemove) { toast.error('Pick two different TPAs'); return; }
    const keepName = items.find((t) => t._id === mergeKeep)?.name || 'the kept TPA';
    const removeName = items.find((t) => t._id === mergeRemove)?.name || 'the other TPA';
    const ok = await confirm(
      `Merge "${removeName}" into "${keepName}"? All its claims move to "${keepName}", then "${removeName}" is deleted. This can't be undone.`,
      { title: 'Merge TPAs', confirmLabel: 'Merge', variant: 'danger' },
    );
    if (!ok) return;
    setMerging(true);
    try {
      const { data } = await mergeTPAAPI(mergeRemove, mergeKeep);
      toast.success(data?.message || 'TPAs merged');
      closeMerge();
      fetchItems();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Merge failed');
    } finally {
      setMerging(false);
    }
  };

  const handleDelete = async (id, name) => {
    if (!await confirm(`Delete "${name}"?`, { title: 'Delete TPA', confirmLabel: 'Delete' })) return;
    try {
      await deleteTPAAPI(id);
      toast.success('Deleted');
      fetchItems();
    } catch { toast.error('Failed to delete'); }
  };

  // ─── Multi-select + bulk status automation ────────────────────────────────
  const allIds = items.map((i) => i._id);
  const allSelected = allIds.length > 0 && selectedIds.length === allIds.length;
  const someSelected = selectedIds.length > 0 && !allSelected;
  const toggleOne = (id) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleAll = () => setSelectedIds(allSelected ? [] : allIds);
  const clearSelection = () => setSelectedIds([]);

  const handleBulkApply = async (statusAutomation) => {
    const willClear = !statusAutomation.length;
    const ok = await confirm(
      willClear
        ? `Clear status automation on ${selectedIds.length} selected TPA(s)?`
        : `Apply this status automation to ${selectedIds.length} selected TPA(s)? This replaces their existing rules.`,
      { title: 'Apply Status Automation', confirmLabel: willClear ? 'Clear' : 'Apply', variant: willClear ? 'danger' : 'primary' },
    );
    if (!ok) return;
    setApplying(true);
    try {
      const { data } = await bulkTPAStatusAutomationAPI(selectedIds, statusAutomation);
      toast.success(data?.message || 'Status automation applied');
      setBulkOpen(false);
      clearSelection();
      fetchItems();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Failed to apply');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div>
      {(canCreate || canDelete) && (
        <div className="flex justify-end mb-4 gap-2">
          {canDelete && (
            <button
              onClick={() => setMergeOpen(true)}
              title="Consolidate two duplicate TPA entries into one"
              className="flex items-center gap-2 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 px-4 py-3 rounded-lg text-sm font-medium transition-colors"
            >
              <HiOutlineSwitchHorizontal className="w-5 h-5" /> Merge Duplicates
            </button>
          )}
          {canCreate && (
            <button
              onClick={() => setImportOpen(true)}
              className="flex items-center gap-2 bg-white border border-primary-600 text-primary-700 hover:bg-primary-50 px-4 py-3 rounded-lg text-sm font-medium transition-colors"
            >
              <HiOutlineUpload className="w-5 h-5" /> Import
            </button>
          )}
          {canCreate && (
            <button
              onClick={() => setModal({ open: true, item: null })}
              className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-4 py-2.5 rounded-lg text-sm font-medium transition-colors"
            >
              <HiOutlinePlus className="w-4 h-4" /> Add TPA
            </button>
          )}
        </div>
      )}

      {canEdit && selectedIds.length > 0 && (
        <div className="flex items-center justify-between gap-3 mb-4 px-4 py-3 bg-primary-50 border border-primary-200 rounded-xl">
          <span className="text-sm font-medium text-primary-800">{selectedIds.length} selected</span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setBulkOpen(true)}
              className="flex items-center gap-1.5 bg-primary-600 hover:bg-primary-700 text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              <HiOutlineLightningBolt className="w-4 h-4" /> Apply Status Automation
            </button>
            <button
              onClick={clearSelection}
              className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-800 px-2 py-2 rounded-lg"
            >
              <HiOutlineX className="w-4 h-4" /> Clear
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {canEdit && (
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      ref={(el) => { if (el) el.indeterminate = someSelected; }}
                      onChange={toggleAll}
                      className="rounded border-gray-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
                    />
                  </th>
                )}
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase">#</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase">TPA Name</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase">Contact Person</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase">Mobile</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase">Email</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase">Address</th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase">Pre-Auth Form</th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan={canEdit ? 9 : 8} className="py-8"><Loader label="Loading…" /></td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={canEdit ? 9 : 8} className="py-8 text-center text-gray-400">No TPAs added yet</td></tr>
              ) : visibleItems.map((item, idx) => (
                <tr key={item._id} className={`hover:bg-gray-50 ${selectedIds.includes(item._id) ? 'bg-primary-50/50' : ''}`}>
                  {canEdit && (
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item._id)}
                        onChange={() => toggleOne(item._id)}
                        className="rounded border-gray-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
                      />
                    </td>
                  )}
                  <td className="py-3 px-4 text-sm text-gray-500">{(currentPage - 1) * pageSize + idx + 1}</td>
                  <td className="py-3 px-4">
                    <div className="text-sm font-medium text-gray-800">{item.name}</div>
                    <StatusAutomationBadges rules={item.statusAutomation} claimStatuses={claimStatuses} />
                  </td>
                  <td className="py-3 px-4 text-sm text-gray-600">{item.contactPerson || '-'}</td>
                  <td className="py-3 px-4 text-sm text-gray-600">{item.mobile || '-'}</td>
                  <td className="py-3 px-4 text-sm text-gray-600">{item.email || '-'}</td>
                  <td className="py-3 px-4 text-sm text-gray-600 max-w-xs truncate" title={item.address || ''}>{item.address || '-'}</td>
                  <td className="py-3 px-4">
                    <PreAuthFormBadge form={item.preAuthForm} onClick={() => setFormItem(item)} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => setFormItem(item)} title="Cashless pre-auth form"
                        className="p-2 text-gray-500 hover:text-primary-600 hover:bg-primary-50 rounded-lg">
                        <HiOutlineDocumentText className="w-4 h-4" />
                      </button>
                      {canEdit && (
                        <button onClick={() => setModal({ open: true, item })}
                          className="p-2 text-gray-500 hover:text-primary-600 hover:bg-primary-50 rounded-lg">
                          <HiOutlinePencil className="w-4 h-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button onClick={() => handleDelete(item._id, item.name)}
                          className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg">
                          <HiOutlineTrash className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={currentPage}
          pages={pages}
          total={total}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={n => { setPageSize(n); setPage(1); }}
          label="TPAs"
        />
      </div>

      <MasterContactFormModal
        open={modal.open}
        item={modal.item}
        onClose={() => setModal({ open: false, item: null })}
        onSave={handleSave}
        entityLabel="TPA"
        claimStatuses={claimStatuses}
      />

      <MasterImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={fetchItems}
        config={TPA_IMPORT_CONFIG}
      />

      <BulkStatusAutomationModal
        open={bulkOpen}
        count={selectedIds.length}
        entityLabel="TPA"
        entityLabelPlural="TPAs"
        claimStatuses={claimStatuses}
        applying={applying}
        onClose={() => setBulkOpen(false)}
        onApply={handleBulkApply}
      />

      <PreAuthFormModal
        open={!!formItem}
        base="/tpa"
        item={formItem}
        canEdit={canEdit}
        onClose={() => setFormItem(null)}
        onChanged={(id, preAuthForm) => setItems(prev => prev.map(t => (t._id === id ? { ...t, preAuthForm } : t)))}
      />

      {mergeOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-900">Merge Duplicate TPAs</h3>
              <button onClick={closeMerge} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400"><HiOutlineX className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-500">Consolidate two entries for the same TPA. All claims from the removed TPA move to the kept one, then the removed TPA is deleted.</p>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Keep this TPA</label>
                <SearchableSelect value={mergeKeep} onChange={setMergeKeep}
                  placeholder="Select the TPA to keep" searchPlaceholder="Search TPAs..."
                  options={items.map((t) => ({ value: t._id, label: t.name }))} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Remove (merge into the one above)</label>
                <SearchableSelect value={mergeRemove} onChange={setMergeRemove}
                  placeholder="Select the duplicate to remove" searchPlaceholder="Search TPAs..."
                  options={items.filter((t) => t._id !== mergeKeep).map((t) => ({ value: t._id, label: t.name }))} />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button onClick={closeMerge} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">Cancel</button>
                <button onClick={handleMerge} disabled={merging || !mergeKeep || !mergeRemove}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">
                  {merging ? 'Merging…' : 'Merge'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TPAList;
