
import React, { useState } from 'react';
import { Upload, X, CheckCircle2, AlertCircle, Loader2, FileSpreadsheet } from 'lucide-react';

interface CSVUploaderProps {
  onUpload: (data: any[]) => Promise<void>;
  onClose: () => void;
}

export const CSVUploader: React.FC<CSVUploaderProps> = ({ onUpload, onClose }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<'idle' | 'parsing' | 'uploading' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const handleFile = async (selectedFile: File) => {
    if (!selectedFile.name.endsWith('.csv') && !selectedFile.name.endsWith('.txt')) {
      setErrorMessage('Please upload a CSV or Tab-separated text file.');
      setStatus('error');
      return;
    }
    setFile(selectedFile);
    setStatus('parsing');
    
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        const rows = parseCSV(text);
        if (rows.length < 2) throw new Error('File is empty or invalid.');
        
        setStatus('uploading');
        await onUpload(rows);
        setStatus('success');
      } catch (err: any) {
        setErrorMessage(err.message || 'Failed to parse file.');
        setStatus('error');
      }
    };
    reader.readAsText(selectedFile);
  };

  const parseCSV = (text: string) => {
    // Detect delimiter (Tab or Comma)
    const lines = text.split(/\r?\n/).filter(line => line.trim() !== '');
    const firstLine = lines[0];
    const delimiter = firstLine.includes('\t') ? '\t' : ',';
    
    const headers = firstLine.split(delimiter).map(h => h.trim().replace(/^"|"$/g, ''));
    
    return lines.slice(1).map(line => {
      const values = line.split(delimiter).map(v => v.trim().replace(/^"|"$/g, ''));
      const obj: Record<string, string> = {};
      headers.forEach((header, i) => {
        obj[header] = values[i] || '';
      });
      return obj;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 rounded-lg">
              <FileSpreadsheet className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-slate-900">Import Leads from CSV</h3>
              <p className="text-sm text-slate-500">Recover lost database records from Excel exports</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
            <X className="h-5 w-5 text-slate-400" />
          </button>
        </div>

        <div className="p-8">
          {status === 'idle' || status === 'error' ? (
            <div 
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
              }}
              className={`relative border-2 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center transition-all cursor-pointer
                ${isDragging ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:border-slate-300 bg-slate-50/50'}
              `}
              onClick={() => document.getElementById('file-upload')?.click()}
            >
              <input 
                id="file-upload" 
                type="file" 
                className="hidden" 
                accept=".csv,.txt"
                onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              />
              <div className="p-4 bg-white rounded-2xl shadow-sm mb-4">
                <Upload className={`h-8 w-8 ${isDragging ? 'text-blue-500' : 'text-slate-400'}`} />
              </div>
              <p className="text-slate-900 font-semibold text-center">Click or drag CSV file to upload</p>
              <p className="text-slate-500 text-sm mt-1 text-center">Supports Excel exports and Tab-separated values</p>
              
              {status === 'error' && (
                <div className="mt-6 flex items-center gap-2 text-red-600 bg-red-50 px-4 py-2 rounded-lg border border-red-100">
                  <AlertCircle className="h-4 w-4" />
                  <span className="text-xs font-medium">{errorMessage}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 space-y-4">
              {status === 'parsing' || status === 'uploading' ? (
                <>
                  <div className="relative">
                    <div className="w-16 h-16 rounded-full border-4 border-slate-100 border-t-blue-600 animate-spin"></div>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Loader2 className="h-6 w-6 text-blue-600 animate-pulse" />
                    </div>
                  </div>
                  <div className="text-center">
                    <p className="text-slate-900 font-semibold">{status === 'parsing' ? 'Reading File...' : 'Uploading to Supabase...'}</p>
                    <p className="text-slate-500 text-sm">{file?.name}</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-4 bg-green-50 rounded-full">
                    <CheckCircle2 className="h-12 w-12 text-green-500 animate-bounce" />
                  </div>
                  <div className="text-center">
                    <p className="text-slate-900 font-semibold">Import Successful!</p>
                    <p className="text-slate-500 text-sm">Leads have been restored to your dashboard.</p>
                  </div>
                  <button 
                    onClick={onClose}
                    className="mt-4 px-6 py-2 bg-slate-900 text-white rounded-2xl font-semibold hover:bg-slate-800 transition-all"
                  >
                    Back to Dashboard
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="p-6 bg-slate-50 border-t border-slate-100">
          <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-3">Expected CSV Mapping</h4>
          <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-500 font-medium">
            <div className="flex items-center gap-2 bg-white p-1.5 rounded border border-slate-200">
              <div className="w-1 h-1 rounded-full bg-blue-400"></div>
              First Name / Email Address
            </div>
            <div className="flex items-center gap-2 bg-white p-1.5 rounded border border-slate-200">
              <div className="w-1 h-1 rounded-full bg-blue-400"></div>
              Form Name (ID) / Submission ID
            </div>
            <div className="flex items-center gap-2 bg-white p-1.5 rounded border border-slate-200">
              <div className="w-1 h-1 rounded-full bg-blue-400"></div>
              User Agent / User IP
            </div>
            <div className="flex items-center gap-2 bg-white p-1.5 rounded border border-slate-200">
              <div className="w-1 h-1 rounded-full bg-blue-400"></div>
              Referrer / Created At
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
