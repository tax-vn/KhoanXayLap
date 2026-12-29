import { WorkItemTemplate } from '../types/schema';

export type ConstructionWorkCategory = 'PHAN_THO' | 'HOAN_THIEN' | 'MEP' | 'HA_TANG' | 'CAI_TAO';

export const CONSTRUCTION_CATEGORY_LABELS: Record<ConstructionWorkCategory, string> = {
  PHAN_THO: 'Phần thô & Kết cấu',
  HOAN_THIEN: 'Hoàn thiện & Ốp lát',
  MEP: 'Điện nước (MEP)',
  HA_TANG: 'Hạ tầng & San lấp',
  CAI_TAO: 'Cải tạo & Phá dỡ',
};

export const WORK_ITEM_CATEGORY_LABELS: Record<WorkItemTemplate['category'], string> = {
  ...CONSTRUCTION_CATEGORY_LABELS,
  CO_KHI: 'Lắp đặt cơ khí & Máy móc',
  TU_DIEN: 'Đấu nối tủ điện & Điều khiển',
  DAY_ONG: 'Đi dây, cáp & Đường ống',
  CHAY_THU: 'Căn chỉnh & Vận hành chạy thử',
  BAO_TRI: 'Bảo trì & Hiệu chuẩn sau lắp đặt',
};

export const WORK_ITEM_LIBRARY: WorkItemTemplate[] = [
  // Phần thô & Kết cấu
  { id: 'pt-01', category: 'PHAN_THO', name: 'Nhân công đào đất hố móng, rãnh móng thủ công kết hợp sửa hố', unit: 'm3', unitPrice: 145000 },
  { id: 'pt-02', category: 'PHAN_THO', name: 'Nhân công đổ bê tông lót móng đá 4x6 M100', unit: 'm3', unitPrice: 280000 },
  { id: 'pt-03', category: 'PHAN_THO', name: 'Nhân công gia công, lắp dựng cốt thép móng, dầm, cột, sàn', unit: 'kg', unitPrice: 5500 },
  { id: 'pt-04', category: 'PHAN_THO', name: 'Nhân công gia công, lắp dựng và tháo dỡ ván khuôn móng, cột, dầm sàn', unit: 'm2', unitPrice: 135000 },
  { id: 'pt-05', category: 'PHAN_THO', name: 'Nhân công đổ, đầm và bảo dưỡng bê tông kết cấu cột, dầm, sàn', unit: 'm3', unitPrice: 360000 },
  { id: 'pt-06', category: 'PHAN_THO', name: 'Nhân công xây tường gạch ống dày 100mm vữa xi măng M75', unit: 'm2', unitPrice: 125000 },
  { id: 'pt-07', category: 'PHAN_THO', name: 'Nhân công xây tường gạch ống dày 200mm vữa xi măng M75', unit: 'm2', unitPrice: 215000 },
  { id: 'pt-08', category: 'PHAN_THO', name: 'Nhân công lợp mái tôn, lắp dựng xà gồ thép hộp mạ kẽm', unit: 'm2', unitPrice: 110000 },

  // Hoàn thiện & Ốp lát
  { id: 'ht-01', category: 'HOAN_THIEN', name: 'Nhân công trát tường trong, ngoài dày 15mm vữa xi măng M75', unit: 'm2', unitPrice: 95000 },
  { id: 'ht-02', category: 'HOAN_THIEN', name: 'Nhân công cán nền vữa xi măng tạo dốc dày 30mm', unit: 'm2', unitPrice: 75000 },
  { id: 'ht-03', category: 'HOAN_THIEN', name: 'Nhân công ốp gạch tường Ceramic/Granite khu vệ sinh và bếp', unit: 'm2', unitPrice: 145000 },
  { id: 'ht-04', category: 'HOAN_THIEN', name: 'Nhân công lát gạch nền Granite 600x600 hoặc 800x800', unit: 'm2', unitPrice: 135000 },
  { id: 'ht-05', category: 'HOAN_THIEN', name: 'Nhân công thi công chống thấm sàn mái, khu vệ sinh 2 lớp', unit: 'm2', unitPrice: 85000 },
  { id: 'ht-06', category: 'HOAN_THIEN', name: 'Nhân công đóng trần thạch cao khung xương chìm hoàn thiện', unit: 'm2', unitPrice: 90000 },
  { id: 'ht-07', category: 'HOAN_THIEN', name: 'Nhân công bả matit 2 lớp, lăn sơn lót và 2 lớp sơn phủ hoàn thiện', unit: 'm2', unitPrice: 68000 },
  { id: 'ht-08', category: 'HOAN_THIEN', name: 'Nhân công lắp dựng khung bao, cánh cửa nhôm kính và phụ kiện', unit: 'm2', unitPrice: 165000 },

  // MEP
  { id: 'mep-01', category: 'MEP', name: 'Nhân công đục rãnh, đi ống gen âm tường và kéo dây điện chiếu sáng, ổ cắm', unit: 'm2 sàn', unitPrice: 115000 },
  { id: 'mep-02', category: 'MEP', name: 'Nhân công lắp đặt tủ điện tổng, aptomat, công tắc, ổ cắm và đèn LED', unit: 'điểm', unitPrice: 95000 },
  { id: 'mep-03', category: 'MEP', name: 'Nhân công lắp đặt hệ thống ống cấp thoát nước PVC/PPR âm tường, âm sàn', unit: 'md', unitPrice: 85000 },
  { id: 'mep-04', category: 'MEP', name: 'Nhân công lắp đặt thiết bị vệ sinh (bồn cầu, lavabo, vòi sen, bình nóng lạnh)', unit: 'bộ', unitPrice: 350000 },

  // Hạ tầng & San lấp
  { id: 'ha-01', category: 'HA_TANG', name: 'Nhân công san gạt mặt bằng, đầm chặt nền đất K95 thủ công kết hợp đầm cóc', unit: 'm2', unitPrice: 48000 },
  { id: 'ha-02', category: 'HA_TANG', name: 'Nhân công xây hố ga, lắp đặt cống thoát nước bê tông cốt thép D400', unit: 'md', unitPrice: 240000 },
  { id: 'ha-03', category: 'HA_TANG', name: 'Nhân công bó vỉa bê tông, lát gạch terrazzo vỉa hè nội bộ', unit: 'm2', unitPrice: 110000 },
  { id: 'ha-04', category: 'HA_TANG', name: 'Nhân công đổ bê tông sân đường nội bộ dày 15cm, cắt khe co giãn', unit: 'm2', unitPrice: 135000 },

  // Cải tạo & Phá dỡ
  { id: 'ct-01', category: 'CAI_TAO', name: 'Nhân công phá dỡ tường gạch cũ, đục gạch nền, thu gom phế thải ra điểm tập kết', unit: 'm2', unitPrice: 105000 },
  { id: 'ct-02', category: 'CAI_TAO', name: 'Nhân công dóc lớp vữa trát cũ bong tróc, vệ sinh bề mặt kết cấu', unit: 'm2', unitPrice: 65000 },
  { id: 'ct-03', category: 'CAI_TAO', name: 'Nhân công gia cố kết cấu, lắp dựng vách ngăn thạch cao 2 mặt', unit: 'm2', unitPrice: 120000 },
  { id: 'ct-04', category: 'CAI_TAO', name: 'Nhân công vệ sinh công nghiệp và hoàn trả mặt bằng bàn giao', unit: 'm2', unitPrice: 35000 },
];
