import * as XLSX from 'xlsx';
import {
  DRIVER_STATUS_OPTIONS,
  type DriverRecord,
  formatDateBR,
  STATUS_MAP,
  todayISODate,
} from '../types/driver';

export function exportDriversToExcel(
  drivers: DriverRecord[],
  scopeLabel: string = 'todos'
): string {
  const rows = drivers.map((driver, index) => ({
    '#': index + 1,
    'Nome do Motorista': driver.name,
    'Tipo de Veículo': driver.vehicleType || '',
    Placa: driver.plate || '',
    'Data de Envio': formatDateBR(driver.submittedDate),
    Status: STATUS_MAP[driver.status]?.label ?? driver.status,
    Observação: driver.notes || '',
  }));

  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows);

  sheet['!cols'] = [
    { wch: 6 },
    { wch: 32 },
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 22 },
    { wch: 48 },
  ];

  XLSX.utils.book_append_sheet(workbook, sheet, 'Motoristas');

  const summaryRows = [
    { Indicador: 'Total de Motoristas na Exportação', Quantidade: drivers.length },
    ...DRIVER_STATUS_OPTIONS.map((opt) => ({
      Indicador: opt.label,
      Quantidade: drivers.filter((d) => d.status === opt.value).length,
    })),
  ];

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 36 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Resumo');

  const dateStamp = todayISODate();
  const safeScope = scopeLabel.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const filename = `motoristas_cadastro_${safeScope}_${dateStamp}.xlsx`;

  XLSX.writeFile(workbook, filename);
  return filename;
}
