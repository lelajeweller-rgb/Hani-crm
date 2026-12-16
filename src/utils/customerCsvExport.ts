import { CallOutcome, Customer, Language } from '../types';
import { getCategoryLabel, normalizeCustomerCategory } from './customerCategories';
import { downloadFileBlob, DownloadResult } from './fileDownload';

function formatDateTime(iso: string | null | undefined, language: Language): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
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

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCustomersCsvContent(
  customers: Customer[],
  language: Language
): string {
  const isTe = language === 'te';

  const headers = isTe
    ? [
        'క్ర.సం',
        'కస్టమర్ ID',
        'కస్టమర్ పేరు',
        'ID నంబర్',
        'మొబైల్ నంబర్',
        'చిరునామా',
        'గమనికలు',
        'స్థితి',
        'పిన్',
        'రంగు',
        'ఫాలో-అప్ రిమైండర్',
        'రిమైండర్ గమనిక',
        'చివరి కాల్ తేదీ',
        'మొత్తం కాల్స్',
        'చివరి కాల్ ఫలితం',
        'చివరి కాల్ గమనిక',
        'జోడించిన తేదీ',
        'నవీకరించిన తేదీ',
      ]
    : [
        'S.No',
        'Customer ID',
        'Customer Name',
        'ID No.',
        'Mobile Number',
        'Address',
        'Notes',
        'Status',
        'Pinned',
        'Color',
        'Follow-up Reminder',
        'Reminder Note',
        'Last Called Date',
        'Total Calls',
        'Latest Call Outcome',
        'Latest Call Note',
        'Created At',
        'Updated At',
      ];

  const rows = customers.map((c, index) => {
    const history = c.callHistory || [];
    const latestLog = history[0];
    const totalCalls = Math.max(
      history.length,
      (c.calledDates || []).length + (c.lastCalledDate && !(c.calledDates || []).includes(c.lastCalledDate) ? 1 : 0)
    );

    return [
      index + 1,
      c.id || '',
      c.name || '',
      c.accountNumber || '',
      c.mobile || '',
      c.address || '',
      c.notes || '',
      c.isArchived
        ? isTe
          ? 'ఆర్కైవ్'
          : 'Archived'
        : c.isSecondaryList
          ? isTe
            ? 'ప్రత్యేక లిస్ట్'
            : 'Separate List'
          : isTe
            ? 'యాక్టివ్'
            : 'Active',
      c.isPinned ? (isTe ? 'అవును' : 'Yes') : isTe ? 'కాదు' : 'No',
      c.color || 'yellow',
      formatDateTime(c.reminderAt, language),
      c.reminderNote || '',
      c.lastCalledDate || '',
      totalCalls,
      latestLog ? formatOutcome(latestLog.outcome, language) : '',
      latestLog?.note || '',
      formatDateTime(c.createdAt, language),
      formatDateTime(c.updatedAt, language),
    ];
  });

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];

  // Include UTF-8 BOM so Telugu text renders cleanly in Excel and Sheets
  return `\uFEFF${csvLines.join('\r\n')}`;
}

export async function exportCustomersToCsv(
  customers: Customer[],
  language: Language
): Promise<DownloadResult> {
  const csvContent = buildCustomersCsvContent(customers, language);
  const mimeType = 'text/csv;charset=utf-8;';
  const blob = new Blob([csvContent], { type: mimeType });
  const dateStr = new Date().toISOString().slice(0, 10);
  return downloadFileBlob(blob, `customers_export_${dateStr}.csv`, mimeType);
}
