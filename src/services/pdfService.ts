import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

/**
 * Exports a DOM node containing Arabic RTL report markup to a crisp multi-page PDF.
 * Uses html-to-image (SVG foreignObject) so native browser Arabic shaping & ligatures render faithfully.
 */
export async function exportElementToPdf(
  element: HTMLElement,
  filenameBase: string
): Promise<void> {
  const dataUrl = await toPng(element, {
    backgroundColor: '#FFFFFF',
    pixelRatio: 2,
    cacheBust: true,
  });

  const img = new Image();
  img.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('تعذر تجهيز صورة التقرير لتصدير PDF.'));
  });

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;

  const imgWidthMm = usableWidth;
  const imgHeightMm = (img.height * imgWidthMm) / img.width;

  let heightLeft = imgHeightMm;
  let position = margin;

  pdf.addImage(dataUrl, 'PNG', margin, position, imgWidthMm, imgHeightMm);
  heightLeft -= usableHeight;

  while (heightLeft > 1) {
    position = margin - (imgHeightMm - heightLeft);
    pdf.addPage();
    pdf.addImage(dataUrl, 'PNG', margin, position, imgWidthMm, imgHeightMm);
    heightLeft -= usableHeight;
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  pdf.save(`${filenameBase}-${dateStamp}.pdf`);
}
