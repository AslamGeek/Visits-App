import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { Modal } from './Modal';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          compact
            ? 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap'
            : 'inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap'
              : 'inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0'
          }
        >
          <Share className="h-4 w-4 shrink-0" />
          Install on iOS
        </button>

        <Modal open={showIOSGuide} onClose={() => setShowIOSGuide(false)} title="Install CuraField" size="sm">
          <div className="space-y-3 text-sm text-slate-600">
            <p>Install this CRM on your iPhone or iPad for fast full-screen field access:</p>
            <ol className="list-decimal space-y-2 pl-5 text-slate-700">
              <li>Tap the <strong>Share</strong> icon in Safari's toolbar.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong> to launch CuraField from your home screen.</li>
            </ol>
          </div>
        </Modal>
      </>
    );
  }

  return null;
};
