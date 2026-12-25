import * as XLSX from 'xlsx';
import { CallOutcome, Customer, Language } from '../types';
import { getCategoryLabel, normalizeCustomerCategory } from './customerCategories';
import { downloadFileBlob, DownloadOptions, DownloadResult } from './fileDownload';

function formatDateTime(iso: string | null | undefined, language: Language): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleString(language === 'te' ? 'te-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatOutcome(outcome: CallOutcome, language: Language): string {
  if (language === 'te') {
    switch (outcome) {
      case 'spoke':
        return 'మాట్లాడారు';
      case 'interested':
        return 'ఆసక్తి చూపారు';
      case 'no_answer':
        return 'కాల్ ఎత్తలేదు';
      case 'busy':
        return 'బిజీ / కట్ చేశారు';
      case 'followup_scheduled':
        return 'మళ్లీ ఫాలో-అప్';
    }
  }
  switch (outcome) {
    case 'spoke':
      return 'Spoke';
    case 'interested':
      return 'Interested';
    case 'no_answer':
      return 'No Answer';
    case 'busy':
      return 'Busy';
    case 'followup_scheduled':
      return 'Follow-up Scheduled';
  }
}

export async function exportCustomersToExcel(
  customers: Customer[],
  language: Language,
  fileNamePrefix = 'customers_export',
  options?: DownloadOptions
): Promise<DownloadResult> {
  const isTe = language === 'te';

  const customerRows = customers.map((c, index) => {
    const history = c.callHistory || [];
    const latestLog = history[0];
    const categoryLabel = getCategoryLabel(
      normalizeCustomerCategory(c.category),
      language
    );

    if (isTe) {
      return {
        'క్ర.సం': index + 1,
        'కస్టమర్ పేరు': c.name || '',
        'ID నంబర్': c.accountNumber || '',
        'వర్గం': categoryLabel,
        'మొబైల్ నంబర్': c.mobile || '',
        'చిరునామా': c.address || '',
        'గమనికలు': c.notes || '',
        'స్థితి': c.isArchived
          ? 'ఆర్కైవ్'
          : c.isSecondaryList
          ? 'ప్రత్యేక లిస్ట్'
          : 'యాక్టివ్',
        'పిన్': c.isPinned ? 'అవును' : 'కాదు',
        'రంగు': c.color || 'yellow',
        'ఫాలో-అప్ రిమైండర్': formatDateTime(c.reminderAt, language),
        'రిమైండర్ గమనిక': c.reminderNote || '',
        'చివరి కాల్ తేదీ': c.lastCalledDate || '',
        'మొత్తం కాల్స్': history.length,
        'చివరి కాల్ ఫలితం': latestLog ? formatOutcome(latestLog.outcome, language) : '',
        'జోడించిన తేదీ': formatDateTime(c.createdAt, language),
      };
    }

    return {
      'S.No': index + 1,
      'Customer Name': c.name || '',
      'ID No.': c.accountNumber || '',
      'Category': categoryLabel,
      'Mobile': c.mobile || '',
      'Address': c.address || '',
      'Notes': c.notes || '',
      'Status': c.isArchived
        ? 'Archived'
        : c.isSecondaryList
        ? 'Separate List'
        : 'Active',
      'Pinned': c.isPinned ? 'Yes' : 'No',
      'Color': c.color || 'yellow',
      'Follow-up Reminder': formatDateTime(c.reminderAt, language),
      'Reminder Note': c.reminderNote || '',
      'Last Called Date': c.lastCalledDate || '',
      'Total Call Logs': history.length,
      'Latest Call Outcome': latestLog ? formatOutcome(latestLog.outcome, language) : '',
      'Created At': formatDateTime(c.createdAt, language),
    };
  });

  const workbook = XLSX.utils.book_new();
  const customersSheet = XLSX.utils.json_to_sheet(customerRows);
  customersSheet['!cols'] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 12 },
    { wch: 15 },
    { wch: 24 },
    { wch: 30 },
    { wch: 10 },
    { wch: 8 },
    { wch: 10 },
    { wch: 20 },
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
  ];

  XLSX.utils.book_append_sheet(
    workbook,
    customersSheet,
    isTe ? 'కస్టమర్లు' : 'Customers'
  );

  // Build Call History sheet if any logs exist
  const callLogRows = customers.flatMap((c) =>
    (c.callHistory || []).map((log) =>
      isTe
        ? {
            'కస్టమర్ పేరు': c.name || '',
            'ID నంబర్': c.accountNumber || '',
            'మొబైల్': c.mobile || '',
            'కాల్ సమయం': formatDateTime(log.calledAt, language),
            'ఫలితం': formatOutcome(log.outcome, language),
            'గమనిక': log.note || '',
          }
        : {
            'Customer Name': c.name || '',
            'ID No.': c.accountNumber || '',
            'Mobile': c.mobile || '',
            'Called At': formatDateTime(log.calledAt, language),
            'Outcome': formatOutcome(log.outcome, language),
            'Note': log.note || '',
          }
    )
  );

  if (callLogRows.length > 0) {
    const historySheet = XLSX.utils.json_to_sheet(callLogRows);
    historySheet['!cols'] = [
      { wch: 24 },
      { wch: 12 },
      { wch: 15 },
      { wch: 22 },
      { wch: 20 },
      { wch: 34 },
    ];
    XLSX.utils.book_append_sheet(
      workbook,
      historySheet,
      isTe ? 'కాల్ హిస్టరీ' : 'Call History'
    );
  }

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const mimeType =
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;
  const filename = `${fileNamePrefix}_${dateStr}.xlsx`;
  return downloadFileBlob(blob, filename, mimeType, options);
}
