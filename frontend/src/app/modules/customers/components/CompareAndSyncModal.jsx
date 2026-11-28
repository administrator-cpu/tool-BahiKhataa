import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  Database, 
  Loader2, 
  CheckCircle2, 
  AlertCircle, 
  ArrowRightLeft,
} from 'lucide-react';
import ModalWrapper from '@/app/common/components/ModalWrapper';
import { customerService } from '@/app/modules/customers/customer.service';
import toast from 'react-hot-toast';

const Field = ({ label, children, mono = false }) => (
  <div>
    <p className="m-0 text-[11px] text-[#71717A]">{label}</p>
    <p className={`mt-0.5 text-[13px] text-[#0A0A0A] ${mono ? "font-mono" : ""}`}>{children || "Not on file"}</p>
  </div>
);

export default function CompareAndSyncModal({ isOpen, onClose, customerId, customerName, onSuccess }) {
  const [isLoading, setIsLoading] = useState(true);
  const [isLinking, setIsLinking] = useState(false);
  
  const [matchFound, setMatchFound] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [message, setMessage] = useState('');

  // Fetch the preview data when the modal opens
  useEffect(() => {
    if (!isOpen || !customerId) return;

    const fetchPreview = async () => {
      setIsLoading(true);
      try {
        const response = await customerService.getCRMPreview(customerId);
        
        if (response.data?.matchFound) {
          setMatchFound(true);
          setPreviewData(response.data.data);
        } else {
          setMatchFound(false);
          setMessage(response.data?.message || 'No exact match found in the CRM.');
        }
      } catch (error) {
        console.error("Preview Fetch Error:", error);
        setMatchFound(false);
        setMessage('Failed to communicate with the CRM. Please try again later.');
      } finally {
        setIsLoading(false);
      }
    };

    fetchPreview();
  }, [isOpen, customerId]);

  // Handle the official linking
  const handleLinkAccounts = async () => {
    if (!previewData?.crmPreview?._id) return;
    
    setIsLinking(true);
    try {
      await customerService.linkCRMCustomer(customerId, previewData.crmPreview._id);
      toast.success('Successfully linked to CRM!');
      onSuccess(); // Triggers a refresh in the parent component
      onClose();
    } catch (error) {
      toast.error('Failed to link accounts. Please try again.');
    } finally {
      setIsLinking(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalWrapper
      title="Link to Central CRM"
      subtitle={`Check the match before linking ${customerName || "this customer"}.`}
      onClose={onClose}
      width={matchFound && !isLoading ? 640 : 448}
    >
      {isLoading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-10">
          <Loader2 className="animate-spin text-[#71717A]" size={28} />
          <p className="m-0 text-[13px] text-[#71717A]">Searching the CRM for a match…</p>
        </div>
      ) : !matchFound ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-[#FEF3C7] text-[#92400E]">
            <AlertCircle size={26} />
          </span>
          <h3 className="m-0 text-[16px] font-semibold text-[#0A0A0A]">No automatic match</h3>
          <p className="m-0 max-w-[340px] text-[13px] leading-relaxed text-[#71717A]">
            {message || `We couldn't find "${customerName}" in the CRM.`} Check the spelling matches the CRM, or create the customer there first.
          </p>
          <button type="button" onClick={onClose} className="bk-pill mt-2 h-10 px-5">Close</button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 items-stretch gap-2 md:grid-cols-[minmax(0,1fr)_28px_minmax(0,1fr)]">
            <div className="flex flex-col gap-3 rounded-[18px] bg-white/70 p-4 shadow-[inset_0_0_0_1px_rgba(10,10,10,0.07)]">
              <p className="bk-group-label flex items-center gap-1.5"><Building2 size={13} /> In BahiKhata</p>
              <div>
                <p className="m-0 text-[11px] text-[#71717A]">Company</p>
                <p className="mt-0.5 text-[14px] font-semibold text-[#0A0A0A]">{previewData.bahiKhataCustomer?.companyName}</p>
              </div>
              <Field label="Email">{previewData.bahiKhataCustomer?.email}</Field>
              <Field label="GST number" mono>{previewData.bahiKhataCustomer?.gstNumber}</Field>
            </div>
            <div className="hidden items-center justify-center text-[#A1A1AA] md:flex" aria-hidden="true">
              <ArrowRightLeft size={18} />
            </div>
            <div className="flex flex-col gap-3 rounded-[18px] bg-white/70 p-4 shadow-[inset_0_0_0_1.5px_#A1A1AA]">
              <p className="bk-group-label flex items-center gap-1.5"><Database size={13} /> Best CRM match</p>
              <div>
                <p className="m-0 text-[11px] text-[#71717A]">Company</p>
                <p className="mt-0.5 text-[14px] font-semibold text-[#0A0A0A]">{previewData.crmPreview?.name}</p>
              </div>
              <Field label="Contact">{previewData.crmPreview?.email}</Field>
              <Field label="Locations">{`${previewData.crmPreview?.billingProfile?.length || 0} registered address(es)`}</Field>
            </div>
          </div>
          <p className="m-0 flex items-center gap-2 text-[12px] text-[#71717A]">
            <CheckCircle2 size={14} className="text-[#15803D]" /> Make sure both sides are the same business before linking.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className="bk-quiet" onClick={onClose} disabled={isLinking}>Cancel</button>
            <button type="button" className="bk-pill is-on h-10 px-5" onClick={handleLinkAccounts} disabled={isLinking}>
              {isLinking ? <Loader2 size={15} className="animate-spin" /> : null}
              Link accounts
            </button>
          </div>
        </>
      )}
    </ModalWrapper>
  );
}