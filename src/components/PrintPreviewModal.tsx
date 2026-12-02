import { useRef, useState } from 'react';
import { FileCode2, FileDown, Printer, X } from 'lucide-react';
import { domToPng } from 'modern-screenshot';
import { jsPDF } from 'jspdf';
import { escapeHtml } from '../utils/textProcessing';

export interface PrintableDocumentData {
  title: string;
  subtitle: string;
  sections: Array<{
    heading: string;
    body: string;
  }>;
}

interface PrintPreviewModalProps {
  visible: boolean;
  onClose: () => void;
  documentData: PrintableDocumentData | null;
}

export function PrintPreviewModal({
  visible,
  onClose,
  documentData,
}: PrintPreviewModalProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  if (!visible || !documentData) return null;

  const handleExportPdf = async () => {
    if (!sheetRef.current) return;
    setIsExporting(true);
    try {
      const dataUrl = await domToPng(sheetRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
      });

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Не вдалося завантажити полотно.'));
        img.src = dataUrl;
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const marginMm = 10;
      const pageWidthMm = pdf.internal.pageSize.getWidth();
      const pageHeightMm = pdf.internal.pageSize.getHeight();
      const printableWidthMm = pageWidthMm - marginMm * 2;
      const printableHeightMm = pageHeightMm - marginMm * 2;

      const pxPerMm = img.naturalWidth / printableWidthMm;
      const sliceHeightPx = Math.max(1, Math.floor(printableHeightMm * pxPerMm));

      let offsetPx = 0;
      let pageIndex = 0;

      while (offsetPx < img.naturalHeight) {
        const currentSlicePx = Math.min(
          sliceHeightPx,
          img.naturalHeight - offsetPx
        );
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = img.naturalWidth;
        pageCanvas.height = currentSlicePx;
        const ctx = pageCanvas.getContext('2d');
        if (!ctx) break;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(
          img,
          0,
          offsetPx,
          img.naturalWidth,
          currentSlicePx,
          0,
          0,
          img.naturalWidth,
          currentSlicePx
        );

        const sliceUrl = pageCanvas.toDataURL('image/png');
        const renderHeightMm = currentSlicePx / pxPerMm;

        if (pageIndex > 0) {
          pdf.addPage();
        }
        pdf.addImage(
          sliceUrl,
          'PNG',
          marginMm,
          marginMm,
          printableWidthMm,
          renderHeightMm
        );

        offsetPx += currentSlicePx;
        pageIndex += 1;
      }

      pdf.save(`linguascribe-a4-${new Date().toISOString().slice(0, 10)}.pdf`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportHtml = () => {
    const safeTitle = escapeHtml(documentData.title);
    const safeSubtitle = escapeHtml(documentData.subtitle);
    const sectionsHtml = documentData.sections
      .map(
        (s) =>
          `<section style="margin-bottom:20px;"><h2 style="font-size:14px;color:#4f46e5;margin:0 0 6px 0;">${escapeHtml(s.heading)}</h2><div style="font-size:14px;line-height:1.6;white-space:pre-wrap;color:#0f172a;background:#f8fafc;padding:12px;border-radius:8px;border:1px solid #e2e8f0;">${escapeHtml(s.body)}</div></section>`
      )
      .join('');

    const html = `<!doctype html><html lang="uk"><head><meta charset="utf-8"><title>${safeTitle}</title></head><body style="font-family:system-ui,-apple-system,sans-serif;max-width:780px;margin:40px auto;padding:0 24px;color:#0f172a;"><header style="border-bottom:2px solid #e2e8f0;padding-bottom:14px;margin-bottom:24px;"><h1 style="margin:0;font-size:22px;">${safeTitle}</h1><p style="margin:6px 0 0;color:#64748b;font-size:13px;">${safeSubtitle}</p></header>${sectionsHtml}<footer style="margin-top:32px;border-top:1px solid #e2e8f0;padding-top:12px;font-size:12px;color:#64748b;">Згенеровано в LinguaScribe AI</footer></body></html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `linguascribe-export-${new Date().toISOString().slice(0, 10)}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="print-preview-title"
        className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-slate-100 p-4 sm:p-6 shadow-2xl max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2
              id="print-preview-title"
              className="text-base font-semibold text-slate-900"
            >
              Попередній перегляд A4 та експорт
            </h2>
            <p className="text-xs text-slate-500">
              Багатосторінковий бланк A4 для PDF, автономного HTML або друку
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>{isExporting ? 'Експорт…' : 'Зберегти PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportHtml}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              <span>HTML</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Друк</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрити попередній перегляд"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-y-auto flex-1 flex justify-center">
          <div
            ref={sheetRef}
            className="print-sheet w-full max-w-[740px] bg-white border border-slate-200 rounded-xl p-6 sm:p-10 shadow-sm text-slate-900"
          >
            <div className="border-b border-slate-200 pb-4 mb-6 flex items-baseline justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  {documentData.title}
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  {documentData.subtitle}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {new Date().toLocaleDateString('uk-UA')}
              </span>
            </div>

            <div className="space-y-5">
              {documentData.sections.map((section, idx) => (
                <section key={`${section.heading}-${idx}`}>
                  <h3 className="text-xs font-semibold text-indigo-700 mb-1.5">
                    {section.heading}
                  </h3>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                    {section.body}
                  </div>
                </section>
              ))}
            </div>

            <div className="mt-8 pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-400">
              <span>LinguaScribe AI</span>
              <span>Документ сформовано локально</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
