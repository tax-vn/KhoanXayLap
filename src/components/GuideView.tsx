import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';
import { AccountingStandard, Company } from '../types/schema';
import { MISA_PAYABLE_ACCOUNT_META, MisaPayableAccount } from '../engine/misaJournalEngine';
import { formatVND } from '../exporters/vietnameseMoney';

type GuideSection = 'workflow' | 'accounting' | 'misa' | 'audit';
type AppTargetTab = 'overview' | 'workers' | 'projects' | 'distribution' | 'risks' | 'export';

interface GuideViewProps {
  company: Company;
  onNavigate: (tab: AppTargetTab) => void;
}

export const GuideView: React.FC<GuideViewProps> = ({ company, onNavigate }) => {
  const [section, setSection] = useState<GuideSection>('accounting');
  const [demoStd, setDemoStd] = useState<AccountingStandard>(company.accountingStandard || 'TT133');
  const [demoPayable, setDemoPayable] = useState<MisaPayableAccount>(
    (company.accountingStandard || 'TT133') === 'TT133' ? '334' : '3348'
  );
  const [demoCashAcc, setDemoCashAcc] = useState<'1121' | '1111'>('1121');

  const demoGross = 100_000_000;
  const demoTax = 2_000_000;
  const demoNet = demoGross - demoTax;
  const demoCostAcc = demoStd === 'TT99' ? '622' : '154';

  const demoEntries = [
    {
      step: 'Bút toán 1',
      voucher: 'NVK (Tổng hợp)',
      timing: 'Ngày Biên bản nghiệm thu',
      desc:
        demoStd === 'TT99'
          ? 'Ghi nhận chi phí nhân công trực tiếp khoán tổ đội theo BB nghiệm thu đợt'
          : 'Ghi nhận thẳng chi phí nhân công khoán vào CP SXKD dở dang (gắn Mã CT & KMCP NCTT)',
      debit: demoCostAcc,
      credit: demoPayable,
      amount: demoGross,
    },
    {
      step: 'Bút toán 2',
      voucher: 'NVK (Tổng hợp)',
      timing: 'Ngày Biên bản nghiệm thu',
      desc: 'Khấu trừ thuế TNCN 10% tại nguồn đối với cá nhân không đủ điều kiện Cam kết 08',
      debit: demoPayable,
      credit: '3335',
      amount: demoTax,
    },
    ...(demoStd === 'TT99'
      ? [
          {
            step: 'Bút toán 3',
            voucher: 'NVK / Kết chuyển',
            timing: 'Cuối đợt / Cuối kỳ',
            desc: 'Kết chuyển chi phí nhân công trực tiếp sang TK 154 theo từng Mã công trình (TK 622 về 0)',
            debit: '154',
            credit: '622',
            amount: demoGross,
          },
        ]
      : []),
    {
      step: demoStd === 'TT99' ? 'Bút toán 4' : 'Bút toán 3',
      voucher: demoCashAcc === '1121' ? 'UNC (Ngân hàng)' : 'PC (Quỹ tiền mặt)',
      timing: 'Ngày chi trả tiền khoán',
      desc:
        demoCashAcc === '1121'
          ? 'Chuyển khoản thanh toán thực lĩnh cho công nhân hoặc Tổ trưởng theo Giấy ủy quyền'
          : 'Chi tiền mặt thanh toán thực lĩnh theo Bảng thanh toán khoán có ký nhận',
      debit: demoPayable,
      credit: demoCashAcc,
      amount: demoNet,
    },
  ];

  const handleDemoStdChange = (std: AccountingStandard) => {
    setDemoStd(std);
    if (demoPayable === '334' || demoPayable === '3348') {
      setDemoPayable(std === 'TT133' ? '334' : '3348');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Section Switcher */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Hướng dẫn Sử dụng & Cẩm nang Định khoản Khoán Nhân công Xây dựng
            </h2>
            <p className="text-xs text-slate-500 mt-1 max-w-3xl leading-relaxed">
              Tài liệu nghiệp vụ chuẩn hóa quy trình lập trọn bộ hồ sơ khoán tổ đội năm {company.fiscalYear}, hướng dẫn chọn tài khoản hạch toán theo <strong>Thông tư 133/2016/TT-BTC</strong> & <strong>Thông tư 99/2025/TT-BTC</strong> và cách nhập khẩu trực tiếp vào <strong>MISA SME / MISA AMIS Kế toán</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('export')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap shrink-0"
          >
            Đi tới Xuất Excel MISA & ZIP
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="mt-4 inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setSection('accounting')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              section === 'accounting' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            Định khoản TT 133 / TT 99 & 334 vs 331
          </button>
          <button
            type="button"
            onClick={() => setSection('workflow')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              section === 'workflow' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Quy trình 6 bước lập hồ sơ
          </button>
          <button
            type="button"
            onClick={() => setSection('misa')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              section === 'misa' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            4 bước Import vào MISA SME / AMIS
          </button>
          <button
            type="button"
            onClick={() => setSection('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              section === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Kiểm soát rủi ro Thuế & BHXH
          </button>
        </div>
      </section>

      {/* ================================================================= */}
      {/* TAB 1: ACCOUNTING ENTRIES (TT133 vs TT99 & 334 vs 331 vs 3388)    */}
      {/* ================================================================= */}
      {section === 'accounting' && (
        <div className="space-y-6">
          {/* Interactive Accounting Simulator */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                1. Bảng Mô phỏng Định khoản Minh họa (Ví dụ đợt nghiệm thu 100.000.000 đ)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Chọn chế độ kế toán, tài khoản công nợ đối ứng và hình thức thanh toán để xem ngay bộ bút toán chuẩn sẽ được sinh ra trong file Excel MISA.
              </p>
            </div>

            <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1.5">Chế độ kế toán</label>
                <div className="inline-flex w-full p-0.5 bg-slate-200/80 rounded-md">
                  <button
                    type="button"
                    onClick={() => handleDemoStdChange('TT133')}
                    className={`flex-1 py-1.5 px-2 font-medium rounded ${
                      demoStd === 'TT133' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Thông tư 133/2016
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDemoStdChange('TT99')}
                    className={`flex-1 py-1.5 px-2 font-medium rounded ${
                      demoStd === 'TT99' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Thông tư 99/2025
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1.5">TK Công nợ / Phải trả đối ứng</label>
                <select
                  value={demoPayable}
                  onChange={(e) => setDemoPayable(e.target.value as MisaPayableAccount)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono text-slate-900"
                >
                  {(Object.keys(MISA_PAYABLE_ACCOUNT_META) as MisaPayableAccount[]).map((acc) => (
                    <option key={acc} value={acc}>
                      {MISA_PAYABLE_ACCOUNT_META[acc].shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1.5">Phương thức thanh toán</label>
                <div className="inline-flex w-full p-0.5 bg-slate-200/80 rounded-md">
                  <button
                    type="button"
                    onClick={() => setDemoCashAcc('1121')}
                    className={`flex-1 py-1.5 px-2 font-medium rounded ${
                      demoCashAcc === '1121' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Chuyển khoản (1121)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoCashAcc('1111')}
                    className={`flex-1 py-1.5 px-2 font-medium rounded ${
                      demoCashAcc === '1111' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Tiền mặt (1111)
                  </button>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="py-2.5 px-4 whitespace-nowrap">Bước</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Chứng từ MISA</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Thời điểm ghi sổ</th>
                    <th className="py-2.5 px-3">Nội dung nghiệp vụ</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">TK Nợ</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">TK Có</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Số tiền mẫu (đ)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {demoEntries.map((e, i) => (
                    <tr key={i} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-semibold text-slate-800 whitespace-nowrap">{e.step}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">{e.voucher}</td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{e.timing}</td>
                      <td className="py-2.5 px-3 text-slate-800">{e.desc}</td>
                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-blue-700 whitespace-nowrap">
                        {e.debit}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {e.credit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatVND(e.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>Kiểm tra số dư sau hạch toán:</strong>{' '}
                <span className="font-mono">TK 154</span> = <strong>100.000.000 đ</strong> (tập hợp theo Mã CT) ·{' '}
                {demoStd === 'TT99' && (
                  <>
                    <span className="font-mono">TK 622</span> = <strong>0 đ</strong> ·{' '}
                  </>
                )}
                <span className="font-mono">TK {demoPayable}</span> = <strong>0 đ</strong> ·{' '}
                <span className="font-mono">TK 3335</span> = <strong>2.000.000 đ</strong> (nộp thuế TNCN).
              </div>
            </div>
          </section>

          {/* Deep comparison: TK 334 / 3348 vs TK 331 vs TK 3388 */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                2. Nên chọn TK 334, 3348, 331 hay 3388 cho hình thức Khoán Tổ đội?
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Phân biệt bản chất pháp lý, ưu nhược điểm và cách giải trình khi thanh tra Thuế & BHXH
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Tài khoản</th>
                    <th className="py-3 px-4">Trường hợp áp dụng phù hợp</th>
                    <th className="py-3 px-4">Ưu điểm khi quyết toán</th>
                    <th className="py-3 px-4">Lưu ý giải trình Thuế / BHXH</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700 leading-relaxed">
                  <tr className="bg-blue-50/30">
                    <td className="py-3 px-4 font-mono font-semibold text-blue-800 whitespace-nowrap">
                      TK 3348
                      <div className="text-[11px] font-sans font-normal text-slate-500 mt-0.5">Khuyến nghị chuẩn</div>
                    </td>
                    <td className="py-3 px-4">
                      <strong>Khoán tổ đội cá nhân không có hóa đơn</strong> (Hợp đồng giao khoán + Giấy ủy quyền + Cam kết 08 hoặc khấu trừ 10%). Áp dụng được trên cả TT 99 và mở thêm cấp 2 ở TT 133.
                    </td>
                    <td className="py-3 px-4">
                      Khớp 100% giữa Sổ cái TK 334 với Tờ khai quyết toán TNCN <strong>05/QTT-TNCN</strong> (05-1BK + 05-2BK), đồng thời tách biệt hoàn toàn với <strong>TK 3341</strong> (nhân viên đóng BHXH).
                    </td>
                    <td className="py-3 px-4">
                      Khi BHXH kiểm tra, xuất Sổ chi tiết 3341 khớp quỹ đóng BHXH và Sổ chi tiết 3348 là lao động thời vụ &lt; 14 ngày công/tháng.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      TK 334
                      <div className="text-[11px] font-sans font-normal text-slate-500 mt-0.5">Chuẩn TT 133</div>
                    </td>
                    <td className="py-3 px-4">
                      Doanh nghiệp nhỏ & vừa theo <strong>Thông tư 133/2016</strong> không mở tài khoản cấp 2 cho 334.
                    </td>
                    <td className="py-3 px-4">
                      Đúng nguyên bản Phụ lục 1 Thông tư 133, không cần thêm tài khoản mới trên MISA SME/AMIS; khớp thẳng tổng quỹ lương với tờ khai 05/QTT-TNCN.
                    </td>
                    <td className="py-3 px-4">
                      Nên gắn Mã đối tượng riêng cho nhóm nhân công khoán (VD: đầu mã <span className="font-mono">NV</span>) để dễ lọc tách khi đối chiếu BHXH.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      TK 331
                      <div className="text-[11px] font-sans font-normal text-slate-500 mt-0.5">Theo dõi công nợ</div>
                    </td>
                    <td className="py-3 px-4">
                      (1) Đúng chuẩn cho <strong>Thầu phụ Công ty / Hộ kinh doanh có xuất hóa đơn</strong>.<br />
                      (2) Hoặc kế toán khoán cá nhân muốn theo dõi công nợ ứng – thanh toán từng tổ đội trên phân hệ Công nợ Nhà cung cấp MISA.
                    </td>
                    <td className="py-3 px-4">
                      Dễ theo dõi ứng tiền từng đợt theo từng Tổ trưởng/Hợp đồng trên MISA; không làm phình số dư phát sinh trên Sổ cái 334 khi đối chiếu nhanh với BHXH.
                    </td>
                    <td className="py-3 px-4">
                      Nếu là tổ đội cá nhân (không hóa đơn, có kê 05-2BK), cuối năm <strong>bắt buộc lập bảng giải trình</strong> cộng thêm phát sinh tiền công trên TK 331 để khớp tờ khai 05/QTT-TNCN. Trên MISA khai báo Tổ trưởng/CN ở Danh mục <em>Nhà cung cấp</em>.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      TK 3388
                      <div className="text-[11px] font-sans font-normal text-slate-500 mt-0.5">Phải trả khác</div>
                    </td>
                    <td className="py-3 px-4">
                      Doanh nghiệp muốn tách toàn bộ khoản chi trả khoán thời vụ sang nhóm phải trả khác, tách hẳn khỏi cả 334 và 331.
                    </td>
                    <td className="py-3 px-4">
                      Không lẫn với công nợ nhà cung cấp vật tư (331) và không lẫn với quỹ lương nhân viên văn phòng (334).
                    </td>
                    <td className="py-3 px-4">
                      Tương tự TK 331, khi quyết toán thuế TNCN cần xuất sổ chi tiết 3388 kèm giải trình đối chiếu với Phụ lục 05-2/BK-QTT-TNCN.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* TT 133 vs TT 99 Key Differences */}
          <section className="bg-white border border-slate-200 rounded-lg p-6">
            <h3 className="text-base font-semibold text-slate-900">
              3. Điểm khác biệt cốt lõi giữa Thông tư 133/2016 và Thông tư 99/2025/TT-BTC
            </h3>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-700 leading-relaxed">
              <div className="border border-slate-200 rounded-md p-4">
                <div className="font-semibold text-slate-900 text-sm">Thông tư 133/2016/TT-BTC (Doanh nghiệp nhỏ & vừa)</div>
                <ul className="mt-2.5 space-y-2 list-disc pl-4">
                  <li>
                    <strong>Không có các tài khoản đầu 62x</strong> (621, 622, 623, 627). Toàn bộ chi phí nhân công khoán xây dựng hạch toán thẳng vào <strong>Nợ TK 154</strong>.
                  </li>
                  <li>
                    Khi hạch toán Nợ 154 trên MISA, bắt buộc chọn đầy đủ <strong>Mã Công trình</strong> (hoặc ĐTTHCP) và <strong>Khoản mục chi phí</strong> (VD: <span className="font-mono">NCTT</span>) để lên đúng báo cáo giá thành công trình.
                  </li>
                  <li>
                    Không cần bút toán kết chuyển Nợ 154 / Có 622 cuối kỳ.
                  </li>
                </ul>
              </div>
              <div className="border border-slate-200 rounded-md p-4">
                <div className="font-semibold text-slate-900 text-sm">Thông tư 99/2025/TT-BTC (Hiệu lực 01/01/2026 thay thế TT 200)</div>
                <ul className="mt-2.5 space-y-2 list-disc pl-4">
                  <li>
                    Vẫn giữ nguyên <strong>TK 622 — Chi phí nhân công trực tiếp</strong> làm trạm tập hợp chi phí nhân công xây lắp theo từng công trình.
                  </li>
                  <li>
                    Cuối mỗi đợt hoặc cuối kỳ kế toán, thực hiện kết chuyển <strong>Nợ TK 154 / Có TK 622</strong> để tính giá thành (cuối kỳ TK 622 không có số dư).
                  </li>
                  <li>
                    TT 99 trao quyền <strong>tự chủ mở tài khoản cấp 2</strong> cho TK 334 (doanh nghiệp chủ động dùng <span className="font-mono">334</span> hoặc tách <span className="font-mono">3341</span> / <span className="font-mono">3348</span> tùy nhu cầu quản trị nội bộ).
                  </li>
                </ul>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: 6-STEP USER WORKFLOW                                       */}
      {/* ================================================================= */}
      {section === 'workflow' && (
        <section className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {[
            {
              step: '01',
              title: 'Thiết lập thông tin Doanh nghiệp (MST) & Chế độ kế toán',
              tab: 'overview' as AppTargetTab,
              cta: 'Mở Tổng quan',
              desc: 'Nhấn "Cài đặt MST & Sao lưu JSON" ở góc dưới thanh bên để nhập MST, tên công ty, người đại diện, tài khoản ngân hàng, năm tài chính (2026 mặc định ngưỡng giảm trừ 186 triệu/năm cho Cam kết 08) và chọn chế độ kế toán TT 133 hay TT 99. Hỗ trợ quản lý nhiều công ty theo từng MST độc lập.',
            },
            {
              step: '02',
              title: 'Khai báo Công nhân & Tổ đội (Nhập mẫu Excel hoặc Quét ảnh CCCD)',
              tab: 'workers' as AppTargetTab,
              cta: 'Mở Công nhân & Tổ đội',
              desc: 'Vào mục Công nhân & Tổ đội → nhấn "Nhập mẫu Excel" để tải file .xlsx chuẩn, điền danh sách công nhân (CCCD 12 số, MST cá nhân, STK ngân hàng, vai trò Tổ trưởng / Thợ chính / Thợ phụ) rồi tải lên. Ngoài ra có thể dán nhanh từ Excel hoặc dùng tính năng Quét ảnh CCCD.',
            },
            {
              step: '03',
              title: 'Khai báo Công trình, Mốc Hóa đơn đầu ra & Hạng mục thi công',
              tab: 'projects' as AppTargetTab,
              cta: 'Mở Công trình & Hạng mục',
              desc: 'Nhập từng công trình hoặc nhập hàng loạt bằng file mẫu Excel 2 sheet (Công trình + Hạng mục). Đặc biệt lưu ý nhập chính xác "Ngày xuất hóa đơn đầu ra" vì hệ thống dùng mốc này để khóa ngày Biên bản nghiệm thu (luôn ≤ ngày xuất hóa đơn).',
            },
            {
              step: '04',
              title: 'Chạy thuật toán Rải chi phí & Chấm công chống trùng lặp 100%',
              tab: 'distribution' as AppTargetTab,
              cta: 'Mở Rải chi phí & Chấm công',
              desc: 'Nhấn "Rải chi phí tự động" để thuật toán toán học tự chia đợt nghiệm thu, xếp lịch chấm công 31 ngày không bao giờ trùng ngày giữa 2 công trình, giữ số công/tháng < 14 ngày (tránh rủi ro BHXH) và kiểm soát lũy kế năm không vượt ngưỡng Cam kết 08. Bạn có thể sửa trực tiếp từng ô ngày công, số tiền khoán, ngày chi trả và từng dòng hạng mục nghiệm thu.',
            },
            {
              step: '05',
              title: 'Kiểm tra Rủi ro Thanh tra Thuế / BHXH trước khi chốt sổ',
              tab: 'risks' as AppTargetTab,
              cta: 'Mở Kiểm tra Rủi ro',
              desc: 'Vào mục Kiểm tra Rủi ro để rà soát tự động 7 nhóm tiêu chuẩn: trùng ngày chấm công, nghiệm thu sau hóa đơn đầu ra, vượt 14 công/tháng, thiếu MST khi làm CK08, vượt ngưỡng 186 triệu/năm, lệch 3 chiều nghiệm thu – bảng lương, và rủi ro chi tiền mặt.',
            },
            {
              step: '06',
              title: 'Xuất trọn bộ hồ sơ Word/Excel (.ZIP) & File Định khoản Import MISA',
              tab: 'export' as AppTargetTab,
              cta: 'Mở Xuất Hồ sơ ZIP',
              desc: 'Vào mục Xuất Hồ sơ ZIP để tải file Excel định khoản sẵn theo TT 133/TT 99 nhập vào MISA SME/AMIS, hoặc tải trọn bộ 1-click file .ZIP gồm đầy đủ Hợp đồng giao khoán, Giấy ủy quyền, Biên bản nghiệm thu, Thanh lý, Cam kết 08/CK-TNCN, Bảng chấm công – thanh toán công thức động và Sổ quyết toán 05-2BK.',
            },
          ].map((item) => (
            <div key={item.step} className="p-5 flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4 flex-1 min-w-[260px]">
                <span className="font-mono text-sm font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-md w-9 h-9 flex items-center justify-center shrink-0">
                  {item.step}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(item.tab)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
              >
                {item.cta}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </section>
      )}

      {/* ================================================================= */}
      {/* TAB 3: 4-STEP MISA SME / AMIS IMPORT GUIDE                        */}
      {/* ================================================================= */}
      {section === 'misa' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">
              Hướng dẫn 4 bước nhập file Excel vào MISA SME & MISA AMIS Kế toán không bị lỗi
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              File xuất ra từ mục Xuất Hồ sơ ZIP đã đặt tiêu đề chuẩn MISA ngay tại Dòng 1 (không gộp ô) để phần mềm tự động ghép cột 100%.
            </p>
          </div>
          <div className="p-6 space-y-5 text-xs text-slate-700 leading-relaxed">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-md p-4">
                <div className="font-semibold text-slate-900 text-sm">Bước 1. Khai báo Danh mục trước (tránh lỗi thiếu mã)</div>
                <p className="mt-1.5">
                  Mở Sheet <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">DM_Doi_Tuong_Cong_Trinh</code> để kiểm tra và khai báo/nhập khẩu trước lên MISA:
                </p>
                <ul className="mt-2 list-disc pl-4 space-y-1">
                  <li><strong>Danh mục → Công trình</strong> (hoặc Đối tượng tập hợp chi phí): đúng các mã <span className="font-mono">CT01, CT02...</span></li>
                  <li><strong>Danh mục → Đối tượng</strong>: chọn <em>Nhân viên</em> nếu dùng TK 334/3348/3388, hoặc chọn <em>Nhà cung cấp</em> nếu dùng TK 331.</li>
                  <li><strong>Danh mục → Chi phí → Khoản mục chi phí</strong>: tạo mã <span className="font-mono">NCTT</span> (Nhân công trực tiếp).</li>
                </ul>
              </div>

              <div className="border border-slate-200 rounded-md p-4">
                <div className="font-semibold text-slate-900 text-sm">Bước 2. Import Sheet 1 — Chứng từ nghiệp vụ khác (NVK)</div>
                <p className="mt-1.5">
                  Trên MISA vào <strong>Tổng hợp → Chứng từ nghiệp vụ khác → Nhập từ Excel</strong>:
                </p>
                <ul className="mt-2 list-disc pl-4 space-y-1">
                  <li>Chọn file <span className="font-mono">Hach_Toan_MISA_...xlsx</span>, chọn Sheet <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">NVK_Hach_Toan_Khoan</code>, Dòng tiêu đề = <strong>1</strong>.</li>
                  <li>Kiểm tra ghép cột: Ngày hạch toán, Ngày chứng từ, Số chứng từ, TK Nợ, TK Có, Số tiền, Mã đối tượng, Mã công trình, Mã khoản mục CP.</li>
                  <li>Các dòng cùng Số chứng từ sẽ được MISA tự gom thành 1 chứng từ nghiệm thu nhiều dòng.</li>
                </ul>
              </div>

              <div className="border border-slate-200 rounded-md p-4">
                <div className="font-semibold text-slate-900 text-sm">Bước 3. Import Sheet 2 — Phiếu chi (PC) hoặc Ủy nhiệm chi (UNC)</div>
                <p className="mt-1.5">
                  Tùy hình thức thanh toán của kế hoạch năm, mở phân hệ tương ứng:
                </p>
                <ul className="mt-2 list-disc pl-4 space-y-1">
                  <li>Nếu <strong>Chuyển khoản</strong>: vào <strong>Ngân hàng → Chi tiền gửi → Nhập từ Excel</strong> → chọn Sheet <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">UNC_Chi_Tien_Gui</code>.</li>
                  <li>Nếu <strong>Tiền mặt</strong>: vào <strong>Quỹ → Chi tiền (Phiếu chi) → Nhập từ Excel</strong> → chọn Sheet <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">PC_Chi_Tien_Mat</code>.</li>
                  <li>Đảm bảo số tài khoản ngân hàng công ty đã khai báo trong Danh mục Tài khoản ngân hàng trên MISA.</li>
                </ul>
              </div>

              <div className="border border-slate-200 rounded-md p-4">
                <div className="font-semibold text-slate-900 text-sm">Bước 4. Đối chiếu Bảng cân đối tài khoản trên MISA</div>
                <p className="mt-1.5">
                  Mở Sheet <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">Tong_Hop_Doi_Chieu_So</code> trong file Excel (đã cài sẵn công thức <span className="font-mono">SUMIF</span>) và so với Bảng cân đối tài khoản MISA:
                </p>
                <ul className="mt-2 list-disc pl-4 space-y-1">
                  <li>TK Công nợ đối ứng (334 / 3348 / 331 / 3388): <strong>Dư cuối kỳ = 0</strong> khi đã chi trả hết.</li>
                  <li>TK 622 (nếu áp dụng TT 99 & bật kết chuyển): <strong>Dư cuối kỳ = 0</strong>.</li>
                  <li>TK 154: khớp 100% Tổng chi phí khoán của từng công trình trên Sổ tổng hợp năm.</li>
                  <li>TK 3335: khớp 100% Tổng thuế TNCN 10% đã khấu trừ trên Phụ lục 05-2/BK-QTT-TNCN.</li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* TAB 4: TAX & SOCIAL INSURANCE AUDIT CHECKLIST                     */}
      {/* ================================================================= */}
      {section === 'audit' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">
              6 Nguyên tắc Vàng bảo vệ chi phí khoán nhân công khi thanh tra Thuế & BHXH
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Toàn bộ 6 nguyên tắc này đều được bộ máy kiểm tra rủi ro của XAYLAP-KHOAN PRO tự động rà soát liên tục
            </p>
          </div>
          <div className="divide-y divide-slate-200 text-xs text-slate-700 leading-relaxed">
            {[
              {
                title: '1. Ngày Biên bản nghiệm thu luôn phải ≤ Ngày xuất Hóa đơn đầu ra',
                body: 'Chi phí nhân công thi công phải phát sinh và hoàn thành nghiệm thu trước hoặc cùng thời điểm ghi nhận doanh thu xuất hóa đơn cho Chủ đầu tư. Nếu nghiệm thu sau ngày hóa đơn rất dễ bị loại khỏi chi phí hợp lệ khi tính thuế TNDN.',
              },
              {
                title: '2. Tuyệt đối không trùng ngày chấm công giữa 2 công trình khác nhau',
                body: 'Một công nhân không thể vừa chấm công (X) ở Công trình A, vừa chấm công (X) ở Công trình B trong cùng 1 ngày dương lịch. Đây là lỗi đầu tiên đoàn thanh tra dùng Excel lọc trùng CCCD để loại chi phí.',
              },
              {
                title: '3. Kiểm soát số công dưới 14 ngày/tháng để tránh truy thu BHXH bắt buộc',
                body: 'Theo Luật BHXH, người lao động làm việc có hợp đồng từ đủ 01 tháng trở lên (và không nghỉ không hưởng lương từ 14 ngày làm việc trở lên trong tháng) thuộc diện đóng BHXH bắt buộc. Bật chế độ An toàn BHXH để hệ thống luôn giữ số công thực tế của mỗi công nhân ≤ 13 công/tháng.',
              },
              {
                title: '4. Điều kiện chặt chẽ cho Bản Cam kết 08/CK-TNCN (khấu trừ 0%)',
                body: `Cá nhân chỉ được làm Cam kết 08/CK-TNCN khi: (a) Đã có Mã số thuế cá nhân tại thời điểm cam kết; (b) Chỉ có thu nhập duy nhất thuộc diện khấu trừ 10%; (c) Tổng thu nhập cả năm sau giảm trừ gia cảnh chưa đến mức nộp thuế (mức giảm trừ bản thân áp dụng năm ${company.fiscalYear} hiện đang cấu hình là ${formatVND(company.pitDeductionAnnual)} đ/năm). Nếu vượt ngưỡng hoặc chưa có MST, hệ thống cảnh báo chuyển sang khấu trừ 10%.`,
              },
              {
                title: '5. Hồ sơ pháp lý đầy đủ khi thanh toán qua Tổ trưởng hoặc chuyển khoản',
                body: 'Khi chi trả từ 20 triệu đồng trở lên (hoặc theo quy định thanh toán không dùng tiền mặt mới từ 5 triệu đồng), ưu tiên chuyển khoản ngân hàng. Nếu chuyển khoản gộp qua Tổ trưởng, bắt buộc kẹp kèm Giấy ủy quyền có đầy đủ chữ ký sống của tất cả công nhân trong tổ và bảng thanh toán có chữ ký nhận tiền.',
              },
              {
                title: '6. Đối chiếu khớp 3 chiều tuyệt đối đến từng đồng',
                body: 'Tổng giá trị Khối lượng nghiệm thu (Phụ lục nghiệm thu) = Tổng Thu nhập khoán (Bảng thanh toán lương) = Tổng hạch toán Nợ TK 154/622 trên sổ sách MISA. Không làm tròn lệch giữa các biểu mẫu.',
              },
            ].map((rule, idx) => (
              <div key={idx} className="p-5 flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 text-sm">{rule.title}</div>
                  <p className="mt-1">{rule.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
