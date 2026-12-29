import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  Company,
  ConstructionProject,
  FiscalPlanSnapshot,
  ProjectBatch,
  Worker,
} from '../types/schema';
import {
  formatDateLongVN,
  formatDateVN,
  formatVND,
  numberToVietnameseWords,
} from './vietnameseMoney';

const FONT = 'Times New Roman';
const SIZE_BODY = 26; // 13pt
const SIZE_SMALL = 24; // 12pt
const SIZE_TITLE = 28; // 14pt

// Standard Vietnamese Decree 30/2020/NĐ-CP A4 margins (in twips: 1cm ≈ 567 twips)
const VN_A4_MARGINS = {
  top: 1134, // 2.0 cm
  bottom: 1134, // 2.0 cm
  left: 1701, // 3.0 cm
  right: 850, // 1.5 cm
};

const THIN_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: '333333',
};

const NO_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: 'FFFFFF',
};

const FULL_CELL_BORDERS = {
  top: THIN_BORDER,
  bottom: THIN_BORDER,
  left: THIN_BORDER,
  right: THIN_BORDER,
};

const NO_CELL_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
};

function run(text: string, opts?: { bold?: boolean; italics?: boolean; size?: number; underline?: boolean }) {
  return new TextRun({
    text,
    font: FONT,
    size: opts?.size ?? SIZE_BODY,
    bold: opts?.bold,
    italics: opts?.italics,
    underline: opts?.underline ? {} : undefined,
  });
}

function para(
  children: TextRun[] | string,
  opts?: {
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spaceBefore?: number;
    spaceAfter?: number;
    indentFirstLine?: number;
    bold?: boolean;
    italics?: boolean;
    size?: number;
  }
) {
  const runs =
    typeof children === 'string'
      ? [run(children, { bold: opts?.bold, italics: opts?.italics, size: opts?.size })]
      : children;
  return new Paragraph({
    alignment: opts?.alignment ?? AlignmentType.JUSTIFIED,
    spacing: {
      before: opts?.spaceBefore ?? 60,
      after: opts?.spaceAfter ?? 80,
      line: 276, // 1.15 line spacing
    },
    indent: opts?.indentFirstLine ? { firstLine: opts.indentFirstLine } : undefined,
    children: runs,
  });
}

function nationalHeader(): Paragraph[] {
  return [
    para('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', {
      alignment: AlignmentType.CENTER,
      bold: true,
      size: SIZE_BODY,
      spaceBefore: 0,
      spaceAfter: 20,
    }),
    para('Độc lập - Tự do - Hạnh phúc', {
      alignment: AlignmentType.CENTER,
      bold: true,
      size: SIZE_TITLE,
      spaceBefore: 0,
      spaceAfter: 20,
    }),
    para('————— o0o —————', {
      alignment: AlignmentType.CENTER,
      size: SIZE_SMALL,
      spaceBefore: 0,
      spaceAfter: 180,
    }),
  ];
}

function signatureBlock(leftTitle: string, leftSub: string, rightTitle: string, rightSub: string, leftName?: string, rightName?: string): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: NO_CELL_BORDERS,
            children: [
              para(leftTitle, { alignment: AlignmentType.CENTER, bold: true, spaceAfter: 20 }),
              para(leftSub, { alignment: AlignmentType.CENTER, italics: true, size: SIZE_SMALL, spaceAfter: 650 }),
              para(leftName || '', { alignment: AlignmentType.CENTER, bold: true, spaceAfter: 0 }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: NO_CELL_BORDERS,
            children: [
              para(rightTitle, { alignment: AlignmentType.CENTER, bold: true, spaceAfter: 20 }),
              para(rightSub, { alignment: AlignmentType.CENTER, italics: true, size: SIZE_SMALL, spaceAfter: 650 }),
              para(rightName || '', { alignment: AlignmentType.CENTER, bold: true, spaceAfter: 0 }),
            ],
          }),
        ],
      }),
    ],
  });
}

function makeCell(
  text: string,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    widthPct?: number;
    shadingFill?: string;
    size?: number;
  }
): TableCell {
  return new TableCell({
    width: opts?.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    borders: FULL_CELL_BORDERS,
    shading: opts?.shadingFill ? { fill: opts.shadingFill } : undefined,
    margins: { top: 80, bottom: 80, left: 100, right: 100 },
    children: [
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.LEFT,
        spacing: { before: 20, after: 20, line: 240 },
        children: [
          run(text, {
            bold: opts?.bold,
            italics: opts?.italics,
            size: opts?.size ?? SIZE_SMALL,
          }),
        ],
      }),
    ],
  });
}

function createDoc(children: (Paragraph | Table)[]): Document {
  return new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906, // A4 width in twips
              height: 16838, // A4 height in twips
            },
            margin: VN_A4_MARGINS,
          },
        },
        children,
      },
    ],
  });
}

function getPaymentMethodLabel(method: FiscalPlanSnapshot['paymentMethod']): string {
  switch (method) {
    case 'CHUYEN_KHOAN_CA_NHAN':
      return 'Chuyển khoản trực tiếp vào tài khoản ngân hàng cá nhân của từng công nhân';
    case 'CHUYEN_KHOAN_TO_TRUONG':
      return 'Chuyển khoản vào tài khoản của Tổ trưởng đại diện (theo Giấy ủy quyền của tập thể tổ đội)';
    case 'TIEN_MAT':
      return 'Tiền mặt (có phiếu chi và bảng ký nhận trực tiếp của từng công nhân)';
  }
}

/**
 * 1. HỢP ĐỒNG GIAO KHOÁN NHÂN CÔNG
 */
export async function generateLaborContractDocx(
  company: Company,
  project: ConstructionProject,
  leader: Worker | undefined,
  projectWorkers: Worker[],
  plan: FiscalPlanSnapshot
): Promise<Blob> {
  const leaderName = leader?.fullName || '................................';
  const allItems = project.batches.flatMap((b) => b.workItems);
  const aggregatedItems = new Map<string, { name: string; unit: string; qty: number; unitPrice: number; amount: number }>();
  for (const wi of allItems) {
    const key = `${wi.name}|${wi.unit}|${wi.unitPrice}`;
    const existing = aggregatedItems.get(key);
    if (existing) {
      existing.qty = Math.round((existing.qty + wi.quantity) * 100) / 100;
      existing.amount += wi.amount;
    } else {
      aggregatedItems.set(key, {
        name: wi.name,
        unit: wi.unit,
        qty: wi.quantity,
        unitPrice: wi.unitPrice,
        amount: wi.amount,
      });
    }
  }
  const summaryItems = Array.from(aggregatedItems.values());

  const workTableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        makeCell('STT', { bold: true, align: AlignmentType.CENTER, widthPct: 7, shadingFill: 'F1F5F9' }),
        makeCell('Nội dung công việc giao khoán', { bold: true, align: AlignmentType.CENTER, widthPct: 43, shadingFill: 'F1F5F9' }),
        makeCell('ĐVT', { bold: true, align: AlignmentType.CENTER, widthPct: 10, shadingFill: 'F1F5F9' }),
        makeCell('KL dự kiến', { bold: true, align: AlignmentType.CENTER, widthPct: 12, shadingFill: 'F1F5F9' }),
        makeCell('Đơn giá (đ)', { bold: true, align: AlignmentType.CENTER, widthPct: 13, shadingFill: 'F1F5F9' }),
        makeCell('Thành tiền (đ)', { bold: true, align: AlignmentType.CENTER, widthPct: 15, shadingFill: 'F1F5F9' }),
      ],
    }),
    ...summaryItems.map(
      (item, idx) =>
        new TableRow({
          children: [
            makeCell(String(idx + 1), { align: AlignmentType.CENTER }),
            makeCell(item.name),
            makeCell(item.unit, { align: AlignmentType.CENTER }),
            makeCell(item.qty.toLocaleString('vi-VN'), { align: AlignmentType.RIGHT }),
            makeCell(formatVND(item.unitPrice), { align: AlignmentType.RIGHT }),
            makeCell(formatVND(item.amount), { align: AlignmentType.RIGHT }),
          ],
        })
    ),
    new TableRow({
      children: [
        makeCell('', { bold: true, shadingFill: 'F8FAFC' }),
        makeCell('TỔNG GIÁ TRỊ KHOÁN TẠM TÍNH', { bold: true, shadingFill: 'F8FAFC' }),
        makeCell('', { shadingFill: 'F8FAFC' }),
        makeCell('', { shadingFill: 'F8FAFC' }),
        makeCell('', { shadingFill: 'F8FAFC' }),
        makeCell(formatVND(project.allocatedBudget), { bold: true, align: AlignmentType.RIGHT, shadingFill: 'F8FAFC' }),
      ],
    }),
  ];

  const doc = createDoc([
    ...nationalHeader(),
    para('HỢP ĐỒNG GIAO KHOÁN NHÂN CÔNG THI CÔNG XÂY DỰNG', {
      alignment: AlignmentType.CENTER,
      bold: true,
      size: SIZE_TITLE,
      spaceAfter: 40,
    }),
    para(`Số: ${project.contractNumber}`, {
      alignment: AlignmentType.CENTER,
      italics: true,
      spaceAfter: 160,
    }),
    para('- Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015 của Quốc hội nước CHXHCN Việt Nam;', { italics: true, size: SIZE_SMALL }),
    para('- Căn cứ Luật Xây dựng và các văn bản hướng dẫn thi hành hiện hành;', { italics: true, size: SIZE_SMALL }),
    para('- Căn cứ Thông tư 111/2013/TT-BTC và Thông tư 80/2021/TT-BTC của Bộ Tài chính về quản lý thuế TNCN;', { italics: true, size: SIZE_SMALL }),
    para('- Căn cứ nhu cầu thi công và khả năng đáp ứng nhân lực thực tế giữa hai bên.', { italics: true, size: SIZE_SMALL, spaceAfter: 140 }),
    para(
      `Hôm nay, ${formatDateLongVN(project.contractDate)}, tại trụ sở ${company.name}, chúng tôi gồm có:`
    ),
    para('BÊN GIAO KHOÁN (BÊN A):', { bold: true, spaceBefore: 120 }),
    para([run('Tên doanh nghiệp: ', { bold: true }), run(company.name)]),
    para([run('Mã số thuế: ', { bold: true }), run(company.mst)]),
    para([run('Địa chỉ trụ sở: ', { bold: true }), run(company.address)]),
    para([run('Đại diện pháp luật: ', { bold: true }), run(`${company.representative}   —   Chức vụ: ${company.repTitle}`)]),
    para([run('Tài khoản ngân hàng: ', { bold: true }), run(`${company.bankAccount} tại ${company.bankName}`)]),
    para('BÊN NHẬN KHOÁN (BÊN B - ĐẠI DIỆN TỔ ĐỘI THI CÔNG):', { bold: true, spaceBefore: 120 }),
    para([run('Ông/Bà: ', { bold: true }), run(`${leaderName} (Đại diện theo Giấy ủy quyền của ${projectWorkers.length} công nhân)`)]),
    para([
      run('Số CCCD: ', { bold: true }),
      run(`${leader?.cccd || '....................'}   —   Ngày cấp: ${formatDateVN(leader?.cccdIssueDate || '')}   —   Nơi cấp: ${leader?.cccdIssuePlace || ''}`),
    ]),
    para([run('Mã số thuế cá nhân: ', { bold: true }), run(leader?.mstCaNhan || '....................')]),
    para([run('Địa chỉ thường trú: ', { bold: true }), run(leader?.address || '....................')]),
    para([run('Tài khoản nhận thanh toán: ', { bold: true }), run(`${leader?.bankAccount || '....................'} tại ${leader?.bankName || '....................'}`)]),
    para(
      'Sau khi bàn bạc, hai bên thống nhất ký kết Hợp đồng giao khoán nhân công với các điều khoản cụ thể như sau:',
      { spaceBefore: 120 }
    ),

    para('ĐIỀU 1. NỘI DUNG CÔNG VIỆC VÀ ĐỊA ĐIỂM THI CÔNG', { bold: true, spaceBefore: 140 }),
    para(`1.1. Bên A đồng ý giao và Bên B đồng ý nhận thi công phần nhân công các hạng mục thuộc công trình: "${project.name}".`),
    para(`1.2. Địa điểm thi công: ${project.location}.`),
    para(`1.3. Chỉ huy trưởng giám sát kỹ thuật phía Bên A: ${project.siteManager}.`),
    para('1.4. Chi tiết danh mục công việc và đơn giá nhân công giao khoán:', { spaceAfter: 100 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: workTableRows,
    }),

    para('ĐIỀU 2. THỜI GIAN THỰC HIỆN', { bold: true, spaceBefore: 160 }),
    para(
      `Thời gian thực hiện hợp đồng từ ngày ${formatDateVN(project.startDate)} đến hết ngày ${formatDateVN(project.endDate)} (chia làm ${project.batches.length} đợt nghiệm thu khối lượng hoàn thành thực tế).`
    ),

    para('ĐIỀU 3. GIÁ TRỊ HỢP ĐỒNG, THANH TOÁN VÀ NGHĨA VỤ THUẾ TNCN', { bold: true, spaceBefore: 140 }),
    para([
      run('3.1. Tổng giá trị giao khoán tạm tính: '),
      run(`${formatVND(project.allocatedBudget)} đồng`, { bold: true }),
      run(` (Bằng chữ: ${numberToVietnameseWords(project.allocatedBudget)}). Giá trị thanh toán chính thức căn cứ theo Biên bản nghiệm thu khối lượng thực tế từng đợt có xác nhận của hai bên.`),
    ]),
    para(`3.2. Hình thức thanh toán: ${getPaymentMethodLabel(plan.paymentMethod)}.`),
    para(
      `3.3. Nghĩa vụ thuế Thu nhập cá nhân (TNCN): Bên A thực hiện khấu trừ 10% thuế TNCN tại nguồn đối với từng cá nhân có thu nhập từ 2.000.000 đồng/lần trở lên, trừ trường hợp cá nhân đã có Mã số thuế và lập Bản cam kết mẫu 08/CK-TNCN (Thông tư 80/2021/TT-BTC) tự chịu trách nhiệm trước pháp luật về tổng thu nhập trong năm tính thuế ${company.fiscalYear} không vượt mức giảm trừ gia cảnh ${formatVND(company.pitDeductionAnnual)} đồng/năm.`
    ),
    para(
      '3.4. Bản chất quan hệ khoán việc: Hai bên xác nhận đây là hợp đồng giao khoán công việc theo khối lượng sản phẩm hoàn thành, không phải quan hệ hợp đồng lao động thường xuyên; Bên B tự chủ tổ chức nhân lực, thời gian làm việc đảm bảo tiến độ và an toàn lao động.'
    ),

    para('ĐIỀU 4. TRÁCH NHIỆM CỦA CÁC BÊN', { bold: true, spaceBefore: 140 }),
    para('4.1. Bên A có trách nhiệm bàn giao mặt bằng, bản vẽ, vật tư đúng tiến độ; tổ chức nghiệm thu kịp thời và thanh toán đầy đủ cho Bên B.'),
    para('4.2. Bên B có trách nhiệm bố trí đúng danh sách công nhân kèm bản sao CCCD hợp lệ, tuân thủ tuyệt đối quy định an toàn lao động, phòng cháy chữa cháy và nội quy công trường; chịu trách nhiệm phân chia tiền công đầy đủ, minh bạch cho từng thành viên theo bảng thanh toán đã ký xác nhận.'),

    para('ĐIỀU 5. HIỆU LỰC HỢP ĐỒNG', { bold: true, spaceBefore: 140 }),
    para(
      'Hợp đồng có hiệu lực kể từ ngày ký và tự động chấm dứt sau khi hai bên ký Biên bản thanh lý hợp đồng và hoàn tất nghĩa vụ thanh toán. Hợp đồng được lập thành 02 (hai) bản có giá trị pháp lý như nhau, mỗi bên giữ 01 bản.',
      { spaceAfter: 240 }
    ),

    signatureBlock(
      'ĐẠI DIỆN BÊN A',
      '(Ký, ghi rõ họ tên và đóng dấu)',
      'ĐẠI DIỆN BÊN B',
      '(Ký và ghi rõ họ tên)',
      company.representative,
      leaderName
    ),
  ]);

  return Packer.toBlob(doc);
}

/**
 * 2. GIẤY ỦY QUYỀN TẬP THỂ CÔNG NHÂN CHO TỔ TRƯỞNG
 */
export async function generateAuthorizationDocx(
  company: Company,
  project: ConstructionProject,
  leader: Worker | undefined,
  projectWorkers: Worker[]
): Promise<Blob> {
  const leaderName = leader?.fullName || '................................';

  const memberRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        makeCell('STT', { bold: true, align: AlignmentType.CENTER, widthPct: 7, shadingFill: 'F1F5F9' }),
        makeCell('Họ và tên công nhân', { bold: true, align: AlignmentType.CENTER, widthPct: 24, shadingFill: 'F1F5F9' }),
        makeCell('Số CCCD', { bold: true, align: AlignmentType.CENTER, widthPct: 18, shadingFill: 'F1F5F9' }),
        makeCell('MST cá nhân', { bold: true, align: AlignmentType.CENTER, widthPct: 16, shadingFill: 'F1F5F9' }),
        makeCell('Địa chỉ thường trú', { bold: true, align: AlignmentType.CENTER, widthPct: 21, shadingFill: 'F1F5F9' }),
        makeCell('Ký tên', { bold: true, align: AlignmentType.CENTER, widthPct: 14, shadingFill: 'F1F5F9' }),
      ],
    }),
    ...projectWorkers.map(
      (w, idx) =>
        new TableRow({
          children: [
            makeCell(String(idx + 1), { align: AlignmentType.CENTER }),
            makeCell(w.fullName, { bold: w.id === leader?.id }),
            makeCell(w.cccd, { align: AlignmentType.CENTER }),
            makeCell(w.mstCaNhan || '-', { align: AlignmentType.CENTER }),
            makeCell(w.address),
            makeCell('', { align: AlignmentType.CENTER }),
          ],
        })
    ),
  ];

  const doc = createDoc([
    ...nationalHeader(),
    para('GIẤY ỦY QUYỀN', {
      alignment: AlignmentType.CENTER,
      bold: true,
      size: SIZE_TITLE,
      spaceAfter: 30,
    }),
    para(`(V/v đại diện ký Hợp đồng giao khoán, nghiệm thu khối lượng và nhận tiền công nhân công)`, {
      alignment: AlignmentType.CENTER,
      italics: true,
      size: SIZE_SMALL,
      spaceAfter: 160,
    }),
    para(`Hôm nay, ${formatDateLongVN(project.contractDate)}, tại công trình "${project.name}" (${project.location}).`),
    para('1. BÊN ỦY QUYỀN (Tập thể công nhân tham gia thi công tổ đội):', { bold: true, spaceBefore: 100 }),
    para(`Gồm ${projectWorkers.length} cá nhân có tên trong danh sách đính kèm dưới đây, cùng nhất trí ủy quyền cho:`, { spaceAfter: 80 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: memberRows,
    }),
    para('2. BÊN ĐƯỢC ỦY QUYỀN (TỔ TRƯỞNG ĐẠI DIỆN):', { bold: true, spaceBefore: 160 }),
    para([run('Ông/Bà: ', { bold: true }), run(leaderName)]),
    para([
      run('Số CCCD: ', { bold: true }),
      run(`${leader?.cccd || ''} — Cấp ngày: ${formatDateVN(leader?.cccdIssueDate || '')} — Nơi cấp: ${leader?.cccdIssuePlace || ''}`),
    ]),
    para([run('Địa chỉ thường trú: ', { bold: true }), run(leader?.address || '')]),
    para([run('Số tài khoản nhận hộ tiền công: ', { bold: true }), run(`${leader?.bankAccount || ''} tại ${leader?.bankName || ''}`)]),

    para('3. PHẠM VI VÀ THỜI HẠN ỦY QUYỀN:', { bold: true, spaceBefore: 120 }),
    para(
      `Thay mặt tập thể công nhân trực tiếp giao dịch, ký kết Hợp đồng giao khoán số ${project.contractNumber}, ký Biên bản nghiệm thu khối lượng từng đợt, ký Biên bản thanh lý hợp đồng và nhận tiền thanh toán từ ${company.name} để chi trả đầy đủ cho từng cá nhân theo Bảng chấm công và Bảng thanh toán khoán.`
    ),
    para(
      `Thời hạn ủy quyền kể từ ngày ${formatDateVN(project.contractDate)} cho đến khi hoàn tất toàn bộ nghĩa vụ quyết toán công trình "${project.name}". Tập thể công nhân cam kết chịu trách nhiệm hoàn toàn về việc ủy quyền này và không khiếu nại về sau.`,
      { spaceAfter: 240 }
    ),
    signatureBlock(
      'XÁC NHẬN CỦA ĐƠN VỊ GIAO KHOÁN',
      '(Ký, ghi rõ họ tên và đóng dấu)',
      'NGƯỜI ĐƯỢC ỦY QUYỀN (TỔ TRƯỞNG)',
      '(Ký và ghi rõ họ tên)',
      company.representative,
      leaderName
    ),
  ]);

  return Packer.toBlob(doc);
}

/**
 * 3. BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG HOÀN THÀNH ĐỢT X
 */
export async function generateAcceptanceReportDocx(
  company: Company,
  project: ConstructionProject,
  batch: ProjectBatch,
  leader: Worker | undefined
): Promise<Blob> {
  const leaderName = leader?.fullName || '................................';

  const itemRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        makeCell('STT', { bold: true, align: AlignmentType.CENTER, widthPct: 7, shadingFill: 'F1F5F9' }),
        makeCell('Tên hạng mục công việc hoàn thành', { bold: true, align: AlignmentType.CENTER, widthPct: 43, shadingFill: 'F1F5F9' }),
        makeCell('ĐVT', { bold: true, align: AlignmentType.CENTER, widthPct: 10, shadingFill: 'F1F5F9' }),
        makeCell('Khối lượng', { bold: true, align: AlignmentType.CENTER, widthPct: 12, shadingFill: 'F1F5F9' }),
        makeCell('Đơn giá (đ)', { bold: true, align: AlignmentType.CENTER, widthPct: 13, shadingFill: 'F1F5F9' }),
        makeCell('Thành tiền (đ)', { bold: true, align: AlignmentType.CENTER, widthPct: 15, shadingFill: 'F1F5F9' }),
      ],
    }),
    ...batch.workItems.map(
      (wi, idx) =>
        new TableRow({
          children: [
            makeCell(String(idx + 1), { align: AlignmentType.CENTER }),
            makeCell(wi.name),
            makeCell(wi.unit, { align: AlignmentType.CENTER }),
            makeCell(wi.quantity.toLocaleString('vi-VN'), { align: AlignmentType.RIGHT }),
            makeCell(formatVND(wi.unitPrice), { align: AlignmentType.RIGHT }),
            makeCell(formatVND(wi.amount), { align: AlignmentType.RIGHT }),
          ],
        })
    ),
    new TableRow({
      children: [
        makeCell('', { bold: true, shadingFill: 'F8FAFC' }),
        makeCell('TỔNG GIÁ TRỊ NGHIỆM THU ĐỢT NÀY', { bold: true, shadingFill: 'F8FAFC' }),
        makeCell('', { shadingFill: 'F8FAFC' }),
        makeCell('', { shadingFill: 'F8FAFC' }),
        makeCell('', { shadingFill: 'F8FAFC' }),
        makeCell(formatVND(batch.budgetAmount), { bold: true, align: AlignmentType.RIGHT, shadingFill: 'F8FAFC' }),
      ],
    }),
  ];

  const doc = createDoc([
    ...nationalHeader(),
    para(`BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG CÔNG VIỆC HOÀN THÀNH`, {
      alignment: AlignmentType.CENTER,
      bold: true,
      size: SIZE_TITLE,
      spaceAfter: 30,
    }),
    para(`Đợt ${String(batch.batchNumber).padStart(2, '0')} — Tháng ${String(batch.month).padStart(2, '0')}/${company.fiscalYear}`, {
      alignment: AlignmentType.CENTER,
      bold: true,
      italics: true,
      spaceAfter: 160,
    }),
    para(`- Căn cứ Hợp đồng giao khoán nhân công số ${project.contractNumber} ký ngày ${formatDateVN(project.contractDate)};`, { italics: true, size: SIZE_SMALL }),
    para(`- Căn cứ tiến độ thi công thực tế từ ngày ${formatDateVN(batch.startDate)} đến ngày ${formatDateVN(batch.endDate)} tại công trình.`, { italics: true, size: SIZE_SMALL, spaceAfter: 120 }),
    para(`Hôm nay, ${formatDateLongVN(batch.acceptanceDate)}, tại công trình "${project.name}" (${project.location}), chúng tôi gồm có:`),
    para([run('1. Đại diện Bên giao khoán (Bên A): ', { bold: true }), run(`${company.name} — Chỉ huy trưởng: ${project.siteManager}`)]),
    para([run('2. Đại diện Bên nhận khoán (Bên B): ', { bold: true }), run(`Ông/Bà ${leaderName} — Tổ trưởng tổ đội (CCCD: ${leader?.cccd || ''})`)]),
    para('Cùng tiến hành kiểm tra, đo đạc và nghiệm thu khối lượng công việc nhân công hoàn thành đợt này với kết quả như sau:', { spaceAfter: 100 }),

    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: itemRows,
    }),

    para([
      run('Tổng giá trị khối lượng nghiệm thu đợt này: ', { bold: true }),
      run(`${formatVND(batch.budgetAmount)} đồng`, { bold: true }),
    ], { spaceBefore: 140 }),
    para([run('Bằng chữ: ', { italics: true }), run(numberToVietnameseWords(batch.budgetAmount), { bold: true, italics: true })]),
    para([
      run('Thuế TNCN khấu trừ tại nguồn (10%): '),
      run(`${formatVND(batch.taxAmount)} đồng`),
      run('   |   Số tiền thực chi thanh toán: '),
      run(`${formatVND(batch.netAmount)} đồng`, { bold: true }),
    ]),
    para(
      'Đánh giá chất lượng & tiến độ: Khối lượng công việc hoàn thành đảm bảo đúng yêu cầu kỹ thuật, bản vẽ thiết kế, an toàn lao động và tiến độ đề ra. Hai bên thống nhất nghiệm thu làm cơ sở thanh toán chi phí nhân công đợt này.',
      { spaceBefore: 100, spaceAfter: 240 }
    ),
    signatureBlock(
      'ĐẠI DIỆN BÊN A (CHỈ HUY TRƯỞNG / GIÁM ĐỐC)',
      '(Ký, ghi rõ họ tên và đóng dấu)',
      'ĐẠI DIỆN BÊN B (TỔ TRƯỞNG)',
      '(Ký và ghi rõ họ tên)',
      company.representative,
      leaderName
    ),
  ]);

  return Packer.toBlob(doc);
}

/**
 * 4. BIÊN BẢN THANH LÝ HỢP ĐỒNG GIAO KHOÁN
 */
export async function generateContractLiquidationDocx(
  company: Company,
  project: ConstructionProject,
  leader: Worker | undefined,
  plan: FiscalPlanSnapshot
): Promise<Blob> {
  const leaderName = leader?.fullName || '................................';
  const totalGross = project.batches.reduce((s, b) => s + b.budgetAmount, 0);
  const totalTax = project.batches.reduce((s, b) => s + b.taxAmount, 0);
  const totalNet = project.batches.reduce((s, b) => s + b.netAmount, 0);
  const lastDate =
    project.batches.length > 0
      ? project.batches[project.batches.length - 1].acceptanceDate
      : project.endDate;

  const batchRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        makeCell('Đợt', { bold: true, align: AlignmentType.CENTER, widthPct: 10, shadingFill: 'F1F5F9' }),
        makeCell('Ngày nghiệm thu', { bold: true, align: AlignmentType.CENTER, widthPct: 18, shadingFill: 'F1F5F9' }),
        makeCell('Giá trị nghiệm thu (đ)', { bold: true, align: AlignmentType.CENTER, widthPct: 24, shadingFill: 'F1F5F9' }),
        makeCell('Thuế TNCN 10% (đ)', { bold: true, align: AlignmentType.CENTER, widthPct: 24, shadingFill: 'F1F5F9' }),
        makeCell('Thực chi thanh toán (đ)', { bold: true, align: AlignmentType.CENTER, widthPct: 24, shadingFill: 'F1F5F9' }),
      ],
    }),
    ...project.batches.map(
      (b) =>
        new TableRow({
          children: [
            makeCell(`Đợt ${String(b.batchNumber).padStart(2, '0')}`, { align: AlignmentType.CENTER }),
            makeCell(formatDateVN(b.acceptanceDate), { align: AlignmentType.CENTER }),
            makeCell(formatVND(b.budgetAmount), { align: AlignmentType.RIGHT }),
            makeCell(formatVND(b.taxAmount), { align: AlignmentType.RIGHT }),
            makeCell(formatVND(b.netAmount), { align: AlignmentType.RIGHT }),
          ],
        })
    ),
    new TableRow({
      children: [
        makeCell('TỔNG', { bold: true, align: AlignmentType.CENTER, shadingFill: 'F8FAFC' }),
        makeCell(`${project.batches.length} đợt`, { bold: true, align: AlignmentType.CENTER, shadingFill: 'F8FAFC' }),
        makeCell(formatVND(totalGross), { bold: true, align: AlignmentType.RIGHT, shadingFill: 'F8FAFC' }),
        makeCell(formatVND(totalTax), { bold: true, align: AlignmentType.RIGHT, shadingFill: 'F8FAFC' }),
        makeCell(formatVND(totalNet), { bold: true, align: AlignmentType.RIGHT, shadingFill: 'F8FAFC' }),
      ],
    }),
  ];

  const doc = createDoc([
    ...nationalHeader(),
    para('BIÊN BẢN THANH LÝ HỢP ĐỒNG GIAO KHOÁN NHÂN CÔNG', {
      alignment: AlignmentType.CENTER,
      bold: true,
      size: SIZE_TITLE,
      spaceAfter: 30,
    }),
    para(`(Kèm theo Hợp đồng số ${project.contractNumber})`, {
      alignment: AlignmentType.CENTER,
      italics: true,
      spaceAfter: 160,
    }),
    para(`Hôm nay, ${formatDateLongVN(lastDate)}, tại văn phòng ${company.name}, chúng tôi gồm có:`),
    para([run('BÊN A (BÊN GIAO KHOÁN): ', { bold: true }), run(`${company.name} — Đại diện: ${company.representative} (${company.repTitle})`)]),
    para([run('BÊN B (BÊN NHẬN KHOÁN): ', { bold: true }), run(`Ông/Bà ${leaderName} — CCCD: ${leader?.cccd || ''} — Đại diện tổ đội thi công`)]),
    para(`Hai bên thống nhất lập Biên bản thanh lý Hợp đồng giao khoán số ${project.contractNumber} thuộc công trình "${project.name}" với các nội dung sau:`),
    para('1. Tổng hợp giá trị quyết toán khối lượng và nghĩa vụ thuế TNCN:', { bold: true, spaceBefore: 120, spaceAfter: 80 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: batchRows,
    }),
    para([
      run('Tổng giá trị quyết toán hợp đồng: ', { bold: true }),
      run(`${formatVND(totalGross)} đồng`, { bold: true }),
      run(` (${numberToVietnameseWords(totalGross)})`),
    ], { spaceBefore: 140 }),
    para(`Hình thức thanh toán: ${getPaymentMethodLabel(plan.paymentMethod)}.`),
    para(
      '2. Kết luận thanh lý: Bên B đã hoàn thành đầy đủ khối lượng công việc đảm bảo chất lượng, kỹ thuật và bàn giao mặt bằng sạch sẽ. Bên A đã quyết toán đầy đủ chi phí nhân công và thực hiện nghĩa vụ kê khai, khấu trừ thuế TNCN theo đúng quy định pháp luật. Hợp đồng giao khoán số ' +
        project.contractNumber +
        ' chấm dứt hiệu lực kể từ ngày ký biên bản này, hai bên không còn khiếu nại hay tranh chấp nào khác.',
      { spaceBefore: 100, spaceAfter: 240 }
    ),
    signatureBlock(
      'ĐẠI DIỆN BÊN A',
      '(Ký, ghi rõ họ tên và đóng dấu)',
      'ĐẠI DIỆN BÊN B',
      '(Ký và ghi rõ họ tên)',
      company.representative,
      leaderName
    ),
  ]);

  return Packer.toBlob(doc);
}

/**
 * 5. BẢN CAM KẾT MẪU 08/CK-TNCN (Thông tư 80/2021/TT-BTC)
 * Mỗi công nhân thuộc diện Cam kết 08 trên 1 trang A4 độc lập
 */
export async function generateCommitment08Docx(
  company: Company,
  workers: Worker[],
  plan: FiscalPlanSnapshot
): Promise<Blob> {
  // Find all workers who used CAM_KET_08 at least once
  const ck08WorkerIds = new Set<string>();
  const workerFirstDate = new Map<string, string>();

  for (const p of plan.projects) {
    for (const b of p.batches) {
      for (const a of b.workerAllocations) {
        if (a.taxMethod === 'CAM_KET_08') {
          ck08WorkerIds.add(a.workerId);
          const prev = workerFirstDate.get(a.workerId);
          if (!prev || b.startDate < prev) {
            workerFirstDate.set(a.workerId, b.startDate);
          }
        }
      }
    }
  }

  const eligibleWorkers = workers.filter((w) => ck08WorkerIds.has(w.id));
  const listToRender = eligibleWorkers.length > 0 ? eligibleWorkers : workers.slice(0, 1);

  const allChildren: (Paragraph | Table)[] = [];

  listToRender.forEach((w, idx) => {
    if (idx > 0) {
      allChildren.push(new Paragraph({ children: [new PageBreak()] }));
    }

    const signDate = workerFirstDate.get(w.id) || `${company.fiscalYear}-01-15`;
    allChildren.push(
      para('Mẫu số: 08/CK-TNCN', {
        alignment: AlignmentType.RIGHT,
        bold: true,
        size: SIZE_SMALL,
        spaceBefore: 0,
        spaceAfter: 10,
      }),
      para('(Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29/9/2021 của Bộ Tài chính)', {
        alignment: AlignmentType.RIGHT,
        italics: true,
        size: 20,
        spaceBefore: 0,
        spaceAfter: 120,
      }),
      ...nationalHeader(),
      para('BẢN CAM KẾT', {
        alignment: AlignmentType.CENTER,
        bold: true,
        size: SIZE_TITLE,
        spaceAfter: 30,
      }),
      para(`(Áp dụng cho cá nhân cư trú có thu nhập từ tiền công, tiền lương năm ${company.fiscalYear})`, {
        alignment: AlignmentType.CENTER,
        italics: true,
        size: SIZE_SMALL,
        spaceAfter: 140,
      }),
      para([run('Kính gửi: ', { bold: true }), run(company.name, { bold: true })]),
      para([run('1. Tên tôi là: ', { bold: true }), run(w.fullName.toUpperCase(), { bold: true })]),
      para([run('2. Mã số thuế cá nhân: ', { bold: true }), run(w.mstCaNhan || '..............................')]),
      para([
        run('3. Số CCCD: ', { bold: true }),
        run(`${w.cccd}   —   Ngày cấp: ${formatDateVN(w.cccdIssueDate)}   —   Nơi cấp: ${w.cccdIssuePlace}`),
      ]),
      para([run('4. Địa chỉ cư trú: ', { bold: true }), run(w.address)]),
      para([run('5. Nơi làm việc (tổ chức trả thu nhập): ', { bold: true }), run(`${company.name} (MST: ${company.mst})`)]),
      para(
        `6. Nội dung cam kết: Tôi cam kết rằng ước tính tổng thu nhập chịu thuế thu nhập cá nhân của tôi trong năm dương lịch ${company.fiscalYear} sau khi trừ gia cảnh chưa đến mức phải nộp thuế thu nhập cá nhân theo quy định hiện hành (mức giảm trừ gia cảnh đối với bản thân người nộp thuế là ${formatVND(company.pitDeductionAnnual)} đồng/năm).`
      ),
      para(
        `Vì vậy, tôi đề nghị ${company.name} tạm thời chưa khấu trừ 10% thuế thu nhập cá nhân khi chi trả thu nhập giao khoán cho tôi trong năm ${company.fiscalYear}.`
      ),
      para(
        'Tôi xin chịu hoàn toàn trách nhiệm trước pháp luật về tính chính xác, trung thực của bản cam kết này. Nếu có sai sót hoặc gian lận, tôi xin chịu xử lý theo quy định của Luật Quản lý thuế.',
        { spaceAfter: 200 }
      ),
      para(`..............., ${formatDateLongVN(signDate)}`, {
        alignment: AlignmentType.RIGHT,
        italics: true,
        spaceAfter: 60,
      }),
      signatureBlock(
        '',
        '',
        'CÁ NHÂN CAM KẾT',
        '(Ký và ghi rõ họ tên)',
        '',
        w.fullName
      )
    );
  });

  return Packer.toBlob(createDoc(allChildren));
}

/**
 * 6. BÌA & MỤC LỤC HỒ SƠ GIẢI TRÌNH THANH TRA THUẾ
 */
export async function generateAuditChecklistDocx(
  company: Company,
  workers: Worker[],
  plan: FiscalPlanSnapshot
): Promise<Blob> {
  const totalBudget = plan.projects.reduce((s, p) => s + p.allocatedBudget, 0);
  const totalTax = plan.projects.reduce(
    (s, p) => s + p.batches.reduce((sb, b) => sb + b.taxAmount, 0),
    0
  );
  const totalNet = totalBudget - totalTax;

  const projectRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        makeCell('Mã CT', { bold: true, align: AlignmentType.CENTER, widthPct: 10, shadingFill: 'F1F5F9' }),
        makeCell('Tên công trình & Số HĐ giao khoán', { bold: true, align: AlignmentType.CENTER, widthPct: 38, shadingFill: 'F1F5F9' }),
        makeCell('HĐ đầu ra', { bold: true, align: AlignmentType.CENTER, widthPct: 14, shadingFill: 'F1F5F9' }),
        makeCell('Số đợt', { bold: true, align: AlignmentType.CENTER, widthPct: 10, shadingFill: 'F1F5F9' }),
        makeCell('Quỹ khoán (đ)', { bold: true, align: AlignmentType.CENTER, widthPct: 15, shadingFill: 'F1F5F9' }),
        makeCell('Thuế TNCN (đ)', { bold: true, align: AlignmentType.CENTER, widthPct: 13, shadingFill: 'F1F5F9' }),
      ],
    }),
    ...plan.projects.map((p) => {
      const pTax = p.batches.reduce((s, b) => s + b.taxAmount, 0);
      return new TableRow({
        children: [
          makeCell(p.code, { align: AlignmentType.CENTER, bold: true }),
          makeCell(`${p.name}\n(HĐ: ${p.contractNumber})`),
          makeCell(formatDateVN(p.outputInvoiceDate), { align: AlignmentType.CENTER }),
          makeCell(String(p.batches.length), { align: AlignmentType.CENTER }),
          makeCell(formatVND(p.allocatedBudget), { align: AlignmentType.RIGHT }),
          makeCell(formatVND(pTax), { align: AlignmentType.RIGHT }),
        ],
      });
    }),
    new TableRow({
      children: [
        makeCell('TỔNG', { bold: true, align: AlignmentType.CENTER, shadingFill: 'F8FAFC' }),
        makeCell(`${plan.projects.length} công trình năm tài chính ${company.fiscalYear}`, { bold: true, shadingFill: 'F8FAFC' }),
        makeCell('', { shadingFill: 'F8FAFC' }),
        makeCell(
          String(plan.projects.reduce((s, p) => s + p.batches.length, 0)),
          { bold: true, align: AlignmentType.CENTER, shadingFill: 'F8FAFC' }
        ),
        makeCell(formatVND(totalBudget), { bold: true, align: AlignmentType.RIGHT, shadingFill: 'F8FAFC' }),
        makeCell(formatVND(totalTax), { bold: true, align: AlignmentType.RIGHT, shadingFill: 'F8FAFC' }),
      ],
    }),
  ];

  const doc = createDoc([
    ...nationalHeader(),
    para(`MỤC LỤC HỒ SƠ CHI PHÍ KHOÁN NHÂN CÔNG XÂY DỰNG NĂM ${company.fiscalYear}`, {
      alignment: AlignmentType.CENTER,
      bold: true,
      size: SIZE_TITLE,
      spaceAfter: 140,
    }),
    para([run('Đơn vị: ', { bold: true }), run(company.name)]),
    para([run('Mã số thuế: ', { bold: true }), run(company.mst)]),
    para([run('Tổng quỹ nhân công khoán quyết toán: ', { bold: true }), run(`${formatVND(totalBudget)} đồng (${numberToVietnameseWords(totalBudget)})`)]),
    para([run('Tổng thuế TNCN khấu trừ tại nguồn: ', { bold: true }), run(`${formatVND(totalTax)} đồng   —   Thực chi: ${formatVND(totalNet)} đồng`)]),
    para([run('Tổng nhân sự tổ đội tham gia: ', { bold: true }), run(`${workers.filter((w) => w.isActive).length} công nhân`)]),
    para('1. Bảng tổng hợp các công trình quyết toán trong năm:', { bold: true, spaceBefore: 140, spaceAfter: 80 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: projectRows,
    }),
    para('2. Danh mục bộ chứng từ kẹp lưu giải trình thanh tra thuế cho từng công trình:', { bold: true, spaceBefore: 160 }),
    para('   [x] 01. Hợp đồng giao khoán nhân công ký với Tổ trưởng đại diện (kèm phụ lục đơn giá).'),
    para('   [x] 02. Giấy ủy quyền tập thể công nhân cho Tổ trưởng (đầy đủ chữ ký và bản sao CCCD 12 số).'),
    para('   [x] 03. Biên bản nghiệm thu khối lượng công việc hoàn thành từng đợt (ngày nghiệm thu <= ngày hóa đơn đầu ra).'),
    para('   [x] 04. Bảng chấm công thực tế hàng ngày (đã kiểm soát chống trùng lặp 100% giữa các công trình).'),
    para('   [x] 05. Bảng thanh toán tiền khoán nhân công, khấu trừ thuế TNCN 10% hoặc Mẫu 08/CK-TNCN.'),
    para('   [x] 06. Biên bản thanh lý hợp đồng giao khoán và Ủy nhiệm chi / Phiếu chi ngân hàng.'),
    para('   [x] 07. Bảng tổng hợp quyết toán thuế TNCN năm (phụ lục 05-2BK-QTT-TNCN).', { spaceAfter: 240 }),
    signatureBlock(
      'NGƯỜI LẬP BIỂU (KẾ TOÁN)',
      '(Ký và ghi rõ họ tên)',
      company.repTitle.toUpperCase(),
      '(Ký, ghi rõ họ tên và đóng dấu)',
      '',
      company.representative
    ),
  ]);

  return Packer.toBlob(doc);
}
