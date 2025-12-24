
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Check } from 'lucide-react';

interface QRDisplayProps {
  roomId: string;
}

const QRDisplay: React.FC<QRDisplayProps> = ({ roomId }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  
  // Always use the origin so we never generate blob or localhost-only links.
  // Use the hash route so QR links work on GitHub Pages without extra server configs.
  const joinUrl = `${window.location.origin}/#join/${roomId}`;

  useEffect(() => {
    const generateQR = async () => {
      try {
        const url = await QRCode.toDataURL(joinUrl, {
          width: 500,
          margin: 1,
          color: {
            dark: '#0f172a',
            light: '#ffffff',
          },
        });
        setQrDataUrl(url);
      } catch (err) {
        console.error("QR Error:", err);
      }
    };
    generateQR();
  }, [joinUrl]);

  const copyToClipboard = () => {
    navigator.clipboard.writeText(joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col items-center bg-white p-6 rounded-[2.5rem] shadow-2xl animate-in zoom-in duration-500 max-w-xs mx-auto border-t-[12px] border-indigo-600">
      <div className="bg-white p-2 rounded-2xl overflow-hidden shadow-inner border border-slate-100 mb-4">
        {qrDataUrl ? (
          <img src={qrDataUrl} alt="Join QR Code" className="w-56 h-56 object-contain" />
        ) : (
          <div className="w-56 h-56 bg-slate-50 animate-pulse flex items-center justify-center rounded-xl">
            <span className="text-slate-300 text-[10px] font-black uppercase tracking-widest">Generating...</span>
          </div>
        )}
      </div>
      
      <div className="w-full text-center space-y-1 mb-4">
        <p className="text-slate-900 font-black text-lg uppercase tracking-tight">Scan to Join</p>
        <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em]">Paradox Lab v2.6</p>
      </div>

      <button 
        onClick={copyToClipboard}
        className="w-full flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-600 py-4 rounded-2xl transition-all active:scale-95 group"
      >
        {copied ? <Check size={18} className="text-green-500" /> : <Copy size={18} className="group-hover:text-indigo-600" />}
        <span className="text-[11px] font-black uppercase tracking-widest">
          {copied ? 'Link Copied!' : 'Copy Invite Link'}
        </span>
      </button>
      
      <p className="mt-4 text-[8px] text-slate-300 break-all font-mono line-clamp-1">{joinUrl}</p>
    </div>
  );
};

export default QRDisplay;
