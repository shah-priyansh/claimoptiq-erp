import React, { useCallback, useEffect, useState } from 'react';
import { HiOutlineX, HiOutlinePaperAirplane, HiOutlineDocumentText } from 'react-icons/hi';
import { toast } from 'react-toastify';
import { getWhatsAppAPI, sendWhatsAppAPI, whatsAppDocumentUrl } from '../../services/api';
import { formatDateTime } from '../../utils/format';

const STATUS_STYLE = {
  accepted: 'bg-gray-100 text-gray-700',
  sent: 'bg-blue-50 text-blue-700',
  delivered: 'bg-green-50 text-green-700',
  read: 'bg-green-100 text-green-800',
  failed: 'bg-red-50 text-red-700',
  received: 'bg-purple-50 text-purple-700',
};

const lastMonthKey = () => {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// Sends one of the Meta-approved WhatsApp templates through the Cloud API with
// its PDF attached. kind = reminder | invoice (invoice id), settlement (claim
// id), report (hospital id; picks a month). The message text is fixed by Meta's
// template approval, so it is shown read-only.
export const WhatsAppSendPanel = ({ kind, id, showText = true }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState('');
  const [month, setMonth] = useState(kind === 'report' ? lastMonthKey() : '');
  const [sending, setSending] = useState(false);

  const params = kind === 'report' ? { month } : undefined;

  const load = useCallback(() => {
    if (!id) return Promise.resolve();
    return getWhatsAppAPI(kind, id, params)
      .then(({ data: d }) => {
        setData(d);
        setPhone((prev) => prev || d.phone || '');
      })
      .catch((err) => {
        setData(null);
        toast.error(err.response?.data?.message || 'Failed to load WhatsApp message');
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, id, month]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const send = async () => {
    if (!phone.trim()) { toast.error('Enter the WhatsApp mobile number'); return; }
    setSending(true);
    try {
      const { data: r } = await sendWhatsAppAPI(kind, id, phone.trim(), params);
      toast.success(`${r.message} to +${r.phone}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send on WhatsApp');
    } finally {
      await load();
      setSending(false);
    }
  };

  if (loading && !data) return <p className="text-sm text-gray-400">Loading…</p>;
  if (!data) return null;

  return (
    <div>
      {kind === 'report' && (
        <label className="flex items-center gap-2 text-sm text-gray-600 mb-3">
          Month
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
          />
        </label>
      )}

      {!data.configured ? (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
          WhatsApp API is not set up on the server yet (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID).
        </p>
      ) : (
        <>
          <p className="text-xs text-gray-500 mb-2">
            {data.summary} · template <code>{data.template}</code> ·{' '}
            <a href={whatsAppDocumentUrl(kind, id, params)} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-primary-600 hover:underline">
              <HiOutlineDocumentText className="w-3.5 h-3.5" /> attached PDF
            </a>
          </p>
          {showText && (
            <pre className="whitespace-pre-wrap font-sans text-xs text-gray-700 bg-[#e7fbe6] border border-green-100 rounded-lg p-3 mb-3 max-h-64 overflow-y-auto">
              {data.text}
            </pre>
          )}
          {data.warning && (
            <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mb-2">{data.warning}</p>
          )}
          <div className="flex gap-2">
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="WhatsApp mobile, e.g. 98765 43210"
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            />
            <button
              onClick={send}
              disabled={sending || data.blocked}
              className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg disabled:opacity-50"
            >
              <HiOutlinePaperAirplane className="w-4 h-4 rotate-90" /> {sending ? 'Sending…' : 'Send'}
            </button>
          </div>
        </>
      )}

      {data.history?.length > 0 && (
        <ul className="mt-3 space-y-1">
          {data.history.map((h) => (
            <li key={h.id} className="flex items-center justify-between text-xs text-gray-600">
              <span>{h.direction === 'in' ? 'From' : 'To'} +{h.phone} · {formatDateTime(h.createdAt)}{h.trigger === 'auto' ? ' · auto' : ''}</span>
              <span title={h.error || ''} className={`px-2 py-0.5 rounded-full capitalize ${STATUS_STYLE[h.status] || 'bg-gray-100 text-gray-700'}`}>
                {h.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const WhatsAppSendModal = ({ open, kind, id, title, onClose }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[95vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h3 className="text-base font-semibold text-gray-800">{title || 'Send on WhatsApp'}</h3>
          <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg">
            <HiOutlineX className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">
          <WhatsAppSendPanel kind={kind} id={id} />
        </div>
        <div className="flex justify-end px-5 py-4 border-t border-gray-100 bg-gray-50">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-lg">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default WhatsAppSendModal;
