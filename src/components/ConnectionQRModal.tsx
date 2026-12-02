import React from 'react';
import { X, User } from 'lucide-react';
import { SeekerConnectionRecord } from '../types';
import { ChartInput } from '../utils/compatibilityEngine';
import { SingleVedicQRCode } from './SingleVedicQRCode';

interface ConnectionQRModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: SeekerConnectionRecord | null;
  scannerChart?: ChartInput;
  availableSeekers?: SeekerConnectionRecord[];
}

export const ConnectionQRModal: React.FC<ConnectionQRModalProps> = ({
  isOpen,
  onClose,
  record,
  scannerChart,
  availableSeekers = [],
}) => {
  if (!isOpen || !record) return null;

  const natalData = {
    name: record.name,
    date: record.date,
    time: record.time,
    city: record.city,
    latitude: record.latitude,
    longitude: record.longitude,
    gender: record.gender,
    maritalStatus: record.maritalStatus,
    phone: record.phone,
    profilePhoto: record.profilePhoto,
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-2xl animate-fade-in font-sans">
      <div className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl bg-slate-950/95 border border-amber-500/30 shadow-[0_0_80px_rgba(245,158,11,0.25)] overflow-hidden">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-gradient-to-r from-amber-950/40 via-purple-950/20 to-slate-950">
          <div className="flex items-center gap-3.5">
            <div className="relative w-10 h-10 rounded-full overflow-hidden border-2 border-amber-400/60 bg-slate-900 flex items-center justify-center shrink-0">
              {record.profilePhoto ? (
                <img
                  src={record.profilePhoto}
                  alt={record.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-5 h-5 text-amber-300" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-white font-mono tracking-wide uppercase">
                  {record.name}&apos;s Vedic QR
                </h3>
                <span className="text-[11px] font-mono text-amber-300">
                  Age {record.age} · {record.gender}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-mono flex items-center gap-2 mt-0.5">
                <span>{record.maritalStatus}</span>
                <span>·</span>
                <span>{record.city}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/5 border border-white/15 text-slate-400 hover:text-white transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1">
          <SingleVedicQRCode
            natalData={natalData}
            planets={record.planets}
            ascendantDegree={record.ascendantDegree}
            dashaData={record.dashaStructure}
            scannerChart={scannerChart}
            availableSeekers={availableSeekers}
            autoScanTarget={true}
          />
        </div>
      </div>
    </div>
  );
};
