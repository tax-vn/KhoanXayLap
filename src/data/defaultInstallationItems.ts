import { WorkItemTemplate } from '../types/schema';

export type InstallationWorkCategory = 'CO_KHI' | 'TU_DIEN' | 'DAY_ONG' | 'CHAY_THU' | 'BAO_TRI';

export const INSTALLATION_CATEGORY_LABELS: Record<InstallationWorkCategory, string> = {
  CO_KHI: 'Lắp đặt cơ khí & Máy móc',
  TU_DIEN: 'Đấu nối tủ điện & Điều khiển',
  DAY_ONG: 'Đi dây, máng cáp & Ống kỹ thuật',
  CHAY_THU: 'Căn chỉnh & Vận hành chạy thử',
  BAO_TRI: 'Bảo trì & Bàn giao sau lắp đặt',
};

export const DEFAULT_INSTALLATION_ITEMS: WorkItemTemplate[] = [
  // Lắp đặt cơ khí & Máy móc
  {
    id: 'ld-ck-01',
    category: 'CO_KHI',
    name: 'Nhân công định vị, căn chỉnh bệ máy và lắp đặt cụm thiết bị cơ khí cố định',
    unit: 'cụm thiết bị',
    unitPrice: 2800000,
  },
  {
    id: 'ld-ck-02',
    category: 'CO_KHI',
    name: 'Nhân công lắp dựng khung giá đỡ, bệ thép và cố định máy móc sản xuất',
    unit: 'bộ',
    unitPrice: 1650000,
  },
  {
    id: 'ld-ck-03',
    category: 'CO_KHI',
    name: 'Nhân công lắp đặt máy nén khí, bơm công nghiệp, van và phụ kiện đường ống',
    unit: 'bộ',
    unitPrice: 1450000,
  },
  {
    id: 'ld-ck-04',
    category: 'CO_KHI',
    name: 'Nhân công lắp đặt cụm dàn lạnh, dàn nóng điều hòa công nghiệp / Chiller / AHU',
    unit: 'cụm thiết bị',
    unitPrice: 2400000,
  },
  {
    id: 'ld-ck-05',
    category: 'CO_KHI',
    name: 'Nhân công lắp đặt băng tải, trục truyền động và cân bằng đồng tâm cơ khí',
    unit: 'hệ thống',
    unitPrice: 4200000,
  },

  // Đấu nối tủ điện & Điều khiển
  {
    id: 'ld-td-01',
    category: 'TU_DIEN',
    name: 'Nhân công lắp đặt, cố định và đấu nối tủ điện phân phối / tủ điều khiển PLC',
    unit: 'bộ',
    unitPrice: 1850000,
  },
  {
    id: 'ld-td-02',
    category: 'TU_DIEN',
    name: 'Nhân công đấu nối cáp động lực, bấm đầu cos, đánh dấu đầu dây và kiểm tra cách điện',
    unit: 'điểm lắp',
    unitPrice: 185000,
  },
  {
    id: 'ld-td-03',
    category: 'TU_DIEN',
    name: 'Nhân công lắp đặt biến tần, khởi động từ, rơ-le bảo vệ và cảm biến tín hiệu',
    unit: 'bộ',
    unitPrice: 950000,
  },
  {
    id: 'ld-td-04',
    category: 'TU_DIEN',
    name: 'Nhân công lắp đặt thiết bị đóng cắt, tiếp địa an toàn và đo điện trở nối đất',
    unit: 'hệ thống',
    unitPrice: 2600000,
  },

  // Đi dây, máng cáp & Ống kỹ thuật
  {
    id: 'ld-do-01',
    category: 'DAY_ONG',
    name: 'Nhân công lắp đặt thang máng cáp, ống thép luồn dây EMT/IMC và ty ren treo đỡ',
    unit: 'mét dài',
    unitPrice: 145000,
  },
  {
    id: 'ld-do-02',
    category: 'DAY_ONG',
    name: 'Nhân công kéo rải cáp điện động lực, cáp điều khiển chống nhiễu theo tuyến',
    unit: 'mét dài',
    unitPrice: 95000,
  },
  {
    id: 'ld-do-03',
    category: 'DAY_ONG',
    name: 'Nhân công lắp đặt đường ống đồng bảo ôn, ống khí nén, ống gió kỹ thuật',
    unit: 'mét dài',
    unitPrice: 165000,
  },
  {
    id: 'ld-do-04',
    category: 'DAY_ONG',
    name: 'Nhân công lắp đặt điểm đấu nối thiết bị đầu cuối (camera, cảm biến, báo cháy, mạng)',
    unit: 'điểm lắp',
    unitPrice: 240000,
  },

  // Căn chỉnh & Vận hành chạy thử
  {
    id: 'ld-ct-01',
    category: 'CHAY_THU',
    name: 'Nhân công kiểm tra thông mạch, thử áp lực, hút chân không và căn chỉnh thông số',
    unit: 'hệ thống',
    unitPrice: 2200000,
  },
  {
    id: 'ld-ct-02',
    category: 'CHAY_THU',
    name: 'Nhân công vận hành chạy thử không tải và có tải, hiệu chuẩn độ chính xác thiết bị',
    unit: 'cụm thiết bị',
    unitPrice: 1950000,
  },
  {
    id: 'ld-ct-03',
    category: 'CHAY_THU',
    name: 'Nhân công chạy thử liên động toàn hệ thống, đo dòng tải và lập biên bản thông số bàn giao',
    unit: 'hệ thống',
    unitPrice: 3200000,
  },

  // Bảo trì & Bàn giao sau lắp đặt
  {
    id: 'ld-bt-01',
    category: 'BAO_TRI',
    name: 'Nhân công kiểm tra tổng thể, siết lại bu-lông / đầu nối và vệ sinh kỹ thuật trước bàn giao',
    unit: 'cụm thiết bị',
    unitPrice: 850000,
  },
  {
    id: 'ld-bt-02',
    category: 'BAO_TRI',
    name: 'Nhân công hướng dẫn vận hành, bảo dưỡng định kỳ và bàn giao hồ sơ kỹ thuật cho khách hàng',
    unit: 'bộ',
    unitPrice: 1200000,
  },
  {
    id: 'ld-bt-03',
    category: 'BAO_TRI',
    name: 'Nhân công bảo trì định kỳ, hiệu chỉnh và thay thế vật tư tiêu hao sau lắp đặt',
    unit: 'hệ thống',
    unitPrice: 1750000,
  },
];
