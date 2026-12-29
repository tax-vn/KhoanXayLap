import JSZip from 'jszip';
import { downloadBlob } from './downloadBlob';
import { Company, FiscalPlanSnapshot, Worker } from '../types/schema';
import {
  generateAcceptanceReportDocx,
  generateAuditChecklistDocx,
  generateAuthorizationDocx,
  generateCommitment08Docx,
  generateContractLiquidationDocx,
  generateInstallationTaskOrderDocx,
  generateLaborContractDocx,
  generateMasterFrameworkContractDocx,
} from './wordExporter';
import {
  generateAnnualTaxSummaryXlsx,
  generateBatchAttendanceAndPayrollXlsx,
  generateWorkerRosterXlsx,
} from './excelExporter';
import {
  generateMisaAccountingXlsx,
  getDefaultMisaOptions,
  MisaExportOptions,
} from './misaExporter';
import {
  resolveAllocationStyle,
  resolveExpenseAccount,
  resolveIndustryMode,
} from '../utils/industryTerminology';

function sanitizeFileSegment(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42);
}

export interface ZipExportProgress {
  percent: number;
  currentFile: string;
  totalFiles: number;
  completedFiles: number;
}

export async function exportFullAuditZipBundle(
  company: Company,
  workers: Worker[],
  plan: FiscalPlanSnapshot,
  onProgress?: (p: ZipExportProgress) => void,
  misaOptions?: MisaExportOptions
): Promise<{ fileName: string; fileCount: number }> {
  const zip = new JSZip();
  const industryMode = resolveIndustryMode(company);
  const allocationStyle = resolveAllocationStyle(company);
  const isInstallFrameworkMode =
    industryMode === 'LAP_DAT' && allocationStyle === 'DON_HANG_NGAN_NGAY';

  const rootName = `HoSo_Khoan_${industryMode === 'LAP_DAT' ? 'LapDat_' : ''}${sanitizeFileSegment(company.mst)}_${company.fiscalYear}`;
  const root = zip.folder(rootName)!;
  const resolvedMisa =
    misaOptions ||
    getDefaultMisaOptions(
      company.accountingStandard || 'TT133',
      resolveExpenseAccount(company)
    );

  // Estimate total files to generate (includes MISA accounting Excel & optional master framework contract)
  const batchCount = plan.projects.reduce((s, p) => s + p.batches.length, 0);
  const totalFiles =
    (isInstallFrameworkMode ? 6 : 5) + plan.projects.length * 3 + batchCount * 2;
  let completedFiles = 0;

  const tick = (currentFile: string) => {
    completedFiles++;
    onProgress?.({
      percent: Math.min(98, Math.round((completedFiles / Math.max(1, totalFiles)) * 100)),
      currentFile,
      totalFiles,
      completedFiles,
    });
  };

  const workerMap = new Map(workers.map((w) => [w.id, w]));

  // 1. 00_Tong_Hop_Nam
  const folderSummary = root.folder('00_Tong_Hop_Nam')!;

  tick('Tong_Hop_Quyet_Toan_Nam_TNCN.xlsx');
  const annualXlsx = await generateAnnualTaxSummaryXlsx(company, workers, plan);
  folderSummary.file(`Tong_Hop_Quyet_Toan_Nam_TNCN_${company.fiscalYear}.xlsx`, annualXlsx);

  tick('Muc_Luc_Ho_So_Giai_Trinh_Thue.docx');
  const checklistDocx = await generateAuditChecklistDocx(company, workers, plan);
  folderSummary.file(`Muc_Luc_Ho_So_Giai_Trinh_Thue_${company.fiscalYear}.docx`, checklistDocx);

  tick('Danh_Sach_Nhan_Su_To_Doi.xlsx');
  const rosterXlsx = await generateWorkerRosterXlsx(company, workers);
  folderSummary.file(`Danh_Sach_Nhan_Su_To_Doi_${company.fiscalYear}.xlsx`, rosterXlsx);

  tick(`Hach_Toan_MISA_${resolvedMisa.standard}_TK${resolvedMisa.expenseAccount}.xlsx`);
  const misaXlsx = await generateMisaAccountingXlsx(company, workers, plan, resolvedMisa);
  folderSummary.file(
    `Hach_Toan_MISA_${resolvedMisa.standard}_TK${resolvedMisa.expenseAccount}_${company.fiscalYear}.xlsx`,
    misaXlsx
  );

  if (isInstallFrameworkMode) {
    tick('Hop_Dong_Nguyen_Tac_Lap_Dat.docx');
    const frameworkDocx = await generateMasterFrameworkContractDocx(
      company,
      plan.projects,
      workers,
      plan
    );
    folderSummary.file(
      `01_Hop_Dong_Nguyen_Tac_Lap_Dat_${company.fiscalYear}.docx`,
      frameworkDocx
    );
  }

  // 2. 01_Cam_Ket_08_TNCN
  const folderCk08 = root.folder('01_Cam_Ket_08_TNCN')!;
  tick('Cam_Ket_08_CK_TNCN_Toan_Bo.docx');
  const ck08Docx = await generateCommitment08Docx(company, workers, plan);
  folderCk08.file(`Cam_Ket_08_CK_TNCN_${company.fiscalYear}.docx`, ck08Docx);

  // 3. 02_Cong_Trinh / 02_Don_Hang_Lap_Dat
  const folderProjects = root.folder(
    isInstallFrameworkMode ? '02_Don_Hang_Lap_Dat' : '02_Cong_Trinh'
  )!;
  for (const proj of plan.projects) {
    const projSlug = `${sanitizeFileSegment(proj.code)}_${sanitizeFileSegment(proj.name)}`;
    const projFolder = folderProjects.folder(projSlug)!;

    const leader = workerMap.get(proj.teamLeaderId);
    const workerIdsInProj = new Set<string>();
    if (proj.teamLeaderId) workerIdsInProj.add(proj.teamLeaderId);
    for (const b of proj.batches) {
      for (const a of b.workerAllocations) {
        workerIdsInProj.add(a.workerId);
      }
    }
    const projectWorkers = workers.filter((w) => workerIdsInProj.has(w.id));

    if (isInstallFrameworkMode) {
      tick(`${proj.code} — Phụ lục / Phiếu giao việc lắp đặt (.docx)`);
      const taskOrderDocx = await generateInstallationTaskOrderDocx(
        company,
        proj,
        leader,
        projectWorkers,
        plan
      );
      projFolder.file(
        `01_Phieu_Giao_Viec_Lap_Dat_${sanitizeFileSegment(proj.code)}.docx`,
        taskOrderDocx
      );
    } else {
      tick(
        `${proj.code} — ${industryMode === 'LAP_DAT' ? 'Hợp đồng giao khoán lắp đặt' : 'Hợp đồng giao khoán'} (.docx)`
      );
      const contractDocx = await generateLaborContractDocx(company, proj, leader, projectWorkers, plan);
      projFolder.file(`01_Hop_Dong_Giao_Khoan_${sanitizeFileSegment(proj.code)}.docx`, contractDocx);
    }

    tick(`${proj.code} — Giấy ủy quyền tổ đội (.docx)`);
    const authDocx = await generateAuthorizationDocx(company, proj, leader, projectWorkers);
    projFolder.file(`02_Giay_Uy_Quyen_To_Doi_${sanitizeFileSegment(proj.code)}.docx`, authDocx);

    tick(`${proj.code} — Biên bản thanh lý (.docx)`);
    const liqDocx = await generateContractLiquidationDocx(company, proj, leader, plan);
    projFolder.file(`04_Bien_Ban_Thanh_Ly_${sanitizeFileSegment(proj.code)}.docx`, liqDocx);

    for (const batch of proj.batches) {
      const batchCode = `Dot_${String(batch.batchNumber).padStart(2, '0')}_T${String(batch.month).padStart(2, '0')}`;
      const batchFolder = projFolder.folder(batchCode)!;

      tick(
        `${proj.code} ${batchCode} — ${industryMode === 'LAP_DAT' ? 'BB Nghiệm thu lắp đặt & chạy thử' : 'Biên bản nghiệm thu'} (.docx)`
      );
      const accDocx = await generateAcceptanceReportDocx(company, proj, batch, leader);
      batchFolder.file(
        industryMode === 'LAP_DAT'
          ? `03_BB_Nghiem_Thu_Lap_Dat_Chay_Thu_${batchCode}.docx`
          : `03_Bien_Ban_Nghiem_Thu_${batchCode}.docx`,
        accDocx
      );

      tick(`${proj.code} ${batchCode} — Chấm công & Thanh toán (.xlsx)`);
      const batchXlsx = await generateBatchAttendanceAndPayrollXlsx(company, proj, batch, workers, plan);
      batchFolder.file(`Bang_Cham_Cong_Thanh_Toan_${batchCode}.xlsx`, batchXlsx);
    }
  }

  onProgress?.({
    percent: 99,
    currentFile: 'Đang nén gói hồ sơ ZIP...',
    totalFiles,
    completedFiles,
  });

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const fileName = `${rootName}.zip`;
  downloadBlob(zipBlob, fileName);

  onProgress?.({
    percent: 100,
    currentFile: `Hoàn tất xuất ${fileName}`,
    totalFiles,
    completedFiles: totalFiles,
  });

  return { fileName, fileCount: completedFiles };
}
