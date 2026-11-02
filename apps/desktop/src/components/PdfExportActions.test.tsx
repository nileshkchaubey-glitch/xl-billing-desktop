import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeApi } from '../features/invoice-entry/InvoiceEditor.fixtures';
import { PdfExportActions, pdfFileName } from './PdfExportActions';

describe('offline native PDF export controls', () => {
  it('saves the selected invoice with filename and reveals the result for sharing', async () => {
    const user = userEvent.setup();
    const exportVisiblePdf = vi.fn().mockResolvedValue({
      path: 'C:\\Synthetic\\invoice.pdf',
      fileName: 'invoice.pdf',
    });
    const revealLastPdf = vi.fn().mockResolvedValue(undefined);
    const onBusyChange = vi.fn();
    render(
      <PdfExportActions
        api={makeApi({ exportVisiblePdf, revealLastPdf })}
        kind="INVOICE"
        fileName={pdfFileName('INVOICE', 'XL/2026-27/0004-R2')}
        onBusyChange={onBusyChange}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Save PDF…' }));
    expect(exportVisiblePdf).toHaveBeenCalledWith(
      'INVOICE',
      'XL-Invoice-XL-2026-27-0004-R2.pdf',
    );
    expect(await screen.findByText('PDF saved: invoice.pdf')).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Show PDF for sharing' }),
    );
    expect(revealLastPdf).toHaveBeenCalledOnce();
    expect(onBusyChange).toHaveBeenCalledWith(true);
    expect(onBusyChange).toHaveBeenCalledWith(false);
  });

  it('cancelling the save dialog is not reported as saved', async () => {
    const user = userEvent.setup();
    const exportVisiblePdf = vi.fn().mockResolvedValue(null);
    render(
      <PdfExportActions
        api={makeApi({ exportVisiblePdf })}
        kind="STATEMENT"
        fileName="XL-Statement-2026-10-23.pdf"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Save PDF…' }));
    await waitFor(() => expect(exportVisiblePdf).toHaveBeenCalledOnce());
    expect(screen.queryByText(/PDF saved:/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Show PDF for sharing' }),
    ).not.toBeInTheDocument();
  });

  it('surfaces native errors and never offers a false share link', async () => {
    const user = userEvent.setup();
    const exportVisiblePdf = vi
      .fn()
      .mockRejectedValue(new Error('Existing PDF cannot be overwritten'));
    render(
      <PdfExportActions
        api={makeApi({ exportVisiblePdf })}
        kind="RECEIPT"
        fileName="XL-Receipt-test.pdf"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Save PDF…' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'cannot be overwritten',
    );
    expect(
      screen.queryByRole('button', { name: 'Show PDF for sharing' }),
    ).not.toBeInTheDocument();
  });

  it('sanitizes file labels but retains the saved document identity for export', () => {
    expect(pdfFileName('RECEIPT', '../\\test::2026-10-23')).toBe(
      'XL-Receipt-test-2026-10-23.pdf',
    );
    expect(pdfFileName('INVOICE', 'हिंदी/ગુજરાતી')).toBe(
      'XL-Invoice-Document.pdf',
    );
  });
});
