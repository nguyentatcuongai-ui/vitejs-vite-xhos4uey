import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  User,
  Shield,
  MapPin,
  Camera,
  Barcode,
  Package,
  Tag,
  FileText,
  CheckCircle,
  XCircle,
  Clock,
  Star,
  Download,
  Lock,
  Edit3,
  History,
  AlertTriangle,
  BarChart3,
  PieChart,
  TrendingUp,
  LogOut,
  Plus,
  RefreshCw,
  Copy,
  Check,
  Eye,
  ChevronRight,
  Calendar,
  Users,
  Database
} from 'lucide-react';

// ============================================================================
// 1. HẰNG SỐ, DỮ LIỆU MẪU & HÀM TIỆN ÍCH (CONSTANTS & HELPERS)
// ============================================================================

const DEMO_USERS = {
  pg: {
    id: 'PG01',
    name: 'Nguyễn Thảo Vy',
    role: 'PG',
    roleLabel: 'Nhân viên PG / PC',
    email: 'vy.pg01@fieldforce.vn',
    phone: '0908123456',
    outletName: 'Co.opmart Cống Quỳnh'
  },
  manager: {
    id: 'MGR01',
    name: 'Trần Quốc Bảo',
    role: 'MANAGER',
    roleLabel: 'Quản lý khu vực',
    email: 'bao.mgr01@fieldforce.vn',
    phone: '0919888999',
    outletName: 'Khu vực TP.HCM'
  },
  super_admin: {
    id: 'ADM01',
    name: 'Lê Minh Quân',
    role: 'SUPER_ADMIN',
    roleLabel: 'Super Admin (Kiểm soát nội bộ)',
    email: 'quan.adm01@fieldforce.vn',
    phone: '0901000999',
    outletName: 'Hội sở chính (HQ)'
  }
};

const INITIAL_STORE = {
  id: 'ST-HCM-CQ01',
  name: 'Co.opmart Cống Quỳnh',
  address: '189C Cống Quỳnh, P. Nguyễn Cư Trinh, Q.1, TP.HCM',
  lat: 10.7662,
  lng: 106.6874,
  radiusMeters: 100,
  currentPg: { id: 'PG01', name: 'Nguyễn Thảo Vy' },
  currentManager: { id: 'MGR01', name: 'Trần Quốc Bảo' }
};

const REPLACEMENT_PGS = [
  { id: 'PG01', name: 'Nguyễn Thảo Vy' },
  { id: 'PG02', name: 'Phạm Thùy Dương' },
  { id: 'PG03', name: 'Võ Hoàng Yến' }
];

const REPLACEMENT_MANAGERS = [
  { id: 'MGR01', name: 'Trần Quốc Bảo' },
  { id: 'MGR02', name: 'Đặng Quốc Khánh' }
];

// Danh mục Barcode đa SKU (1 Barcode -> nhiều biến thể SKU)
const BARCODE_CATALOG = {
  '8934563123456': [
    {
      sku: 'SKU-ST180-CD',
      name: 'Sữa tươi tiệt trùng Có đường 180ml',
      variant: 'Lốc 4 hộp • Vị nguyên bản'
    },
    {
      sku: 'SKU-ST180-ID',
      name: 'Sữa tươi tiệt trùng Ít đường 180ml',
      variant: 'Lốc 4 hộp • Ít đường thanh nhẹ'
    },
    {
      sku: 'SKU-ST180-KD',
      name: 'Sữa tươi tiệt trùng Không đường 180ml',
      variant: 'Lốc 4 hộp • Nhãn xanh không đường'
    }
  ],
  '8934563999001': [
    {
      sku: 'SKU-SCU100-DAU',
      name: 'Sữa chua uống Dâu 100ml',
      variant: 'Lốc 5 chai • Hương dâu tự nhiên'
    },
    {
      sku: 'SKU-SCU100-CAM',
      name: 'Sữa chua uống Cam 100ml',
      variant: 'Lốc 5 chai • Hương cam tươi'
    }
  ]
};

const LEAVE_SUBTYPES = ['Phép năm', 'Nghỉ ốm', 'Việc riêng', 'Không lương'];

const SHIFT_SLOTS = [
  'Ca Sáng (08:00 - 12:00)',
  'Ca Chiều (13:00 - 17:00)',
  'Ca Tối (17:00 - 21:00)',
  'Ca Hành chính (08:30 - 17:30)'
];

const SQL_APPROACH_2 = `-- =========================================================================
-- CÁCH 2: MỞ QUYỀN UPDATE RIÊNG CHO SUPER_ADMIN + TRIGGER KHÓA CỨNG AUDIT
-- =========================================================================

-- 1. Bảng lưu vết kiểm toán khóa cứng (Kể cả Super Admin KHÔNG thể sửa/xóa)
CREATE TABLE audit_trails (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  target_table TEXT NOT NULL,
  target_record_id TEXT NOT NULL,
  editor_snapshot JSONB NOT NULL,
  old_data JSONB NOT NULL,
  new_data JSONB NOT NULL,
  edit_reason TEXT NOT NULL CHECK (length(trim(edit_reason)) > 0),
  trail_hash TEXT NOT NULL,
  edited_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE audit_trails ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow read audit_trails" ON audit_trails FOR SELECT USING (true);
-- Không cấp INSERT/UPDATE/DELETE cho client; chỉ Trigger SECURITY DEFINER được ghi!

-- 2. Chính sách RLS: Chỉ duy nhất vai trò 'super_admin' được chạy UPDATE
CREATE POLICY "Only super_admin can update field_records"
ON field_records
FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid() AND users.role = 'super_admin'
  )
);

-- 3. Trigger tự động sao chép OLD vs NEW vào audit_trails mỗi khi UPDATE
CREATE OR REPLACE FUNCTION fn_audit_super_admin_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NEW.last_edit_reason IS NULL OR length(trim(NEW.last_edit_reason)) = 0 THEN
    RAISE EXCEPTION 'Bat buoc nhap ly do chinh sua (edit_reason)!';
  END IF;

  INSERT INTO audit_trails (
    target_table, target_record_id, editor_snapshot,
    old_data, new_data, edit_reason, trail_hash
  ) VALUES (
    TG_TABLE_NAME, OLD.id::TEXT, NEW.last_editor_snapshot,
    to_jsonb(OLD), to_jsonb(NEW), NEW.last_edit_reason,
    encode(digest(to_jsonb(OLD)::TEXT || to_jsonb(NEW)::TEXT || NOW()::TEXT, 'sha256'), 'hex')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_field_records_audit_update
AFTER UPDATE ON field_records
FOR EACH ROW EXECUTE FUNCTION fn_audit_super_admin_update();`;

const FIELD_LABELS = {
  stockQty: 'Tồn kho thực tế',
  facingCount: 'Số mặt trưng bày',
  expiryDate: 'Hạn sử dụng',
  status: 'Trạng thái',
  note: 'Ghi chú',
  brand: 'Thương hiệu đối thủ',
  promoType: 'Hình thức KM',
  sellingPrice: 'Giá bán KM',
  details: 'Mô tả chi tiết',
  applyDate: 'Ngày áp dụng',
  originalShift: 'Ca gốc',
  reason: 'Lý do đơn từ'
};

// Tạo ngày tương đối theo đồng hồ hiện tại để bộ lọc Hôm nay / 7 ngày qua luôn chính xác
function isoDaysAgo(daysAgo, hour = 9, minute = 15) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function dateKeyLocal(isoOrDate) {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shortDateLabel(dateObj) {
  const d = String(dateObj.getDate()).padStart(2, '0');
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}`;
}

function formatDateTime(iso) {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

function generateHash(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return '0x' + (h >>> 0).toString(16).toUpperCase().padStart(8, '0') + 'E7B';
}

// Tính khoảng cách Haversine giữa 2 tọa độ GPS (mét)
function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function createWatermarkedSvg(title, staffText, storeText, gpsText, timeText, bg = '#0f172a') {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360">
      <rect width="600" height="360" fill="${bg}" />
      <circle cx="520" cy="65" r="95" fill="#4f46e5" opacity="0.24" />
      <circle cx="75" cy="295" r="110" fill="#10b981" opacity="0.18" />
      <rect x="20" y="20" width="235" height="32" rx="8" fill="#10b981" />
      <text x="34" y="41" fill="#ffffff" font-family="sans-serif" font-size="13" font-weight="bold">GPS VERIFIED • WATERMARK</text>
      <text x="24" y="132" fill="#f8fafc" font-family="sans-serif" font-size="22" font-weight="bold">${title}</text>
      <text x="24" y="164" fill="#cbd5e1" font-family="sans-serif" font-size="14">Ảnh hiện trường có lớp đóng dấu chống giả mạo</text>
      <rect x="0" y="246" width="600" height="114" fill="rgba(2,6,23,0.86)" />
      <text x="20" y="274" fill="#34d399" font-family="monospace" font-size="13" font-weight="bold">TIME: ${timeText}</text>
      <text x="20" y="298" fill="#f8fafc" font-family="monospace" font-size="13">GPS : ${gpsText}</text>
      <text x="20" y="322" fill="#e2e8f0" font-family="monospace" font-size="13">NV  : ${staffText}</text>
      <text x="20" y="346" fill="#94a3b8" font-family="monospace" font-size="12">LOC : ${storeText}</text>
    </svg>
  `;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function computeDiffs(oldObj, newObj) {
  const keys = Array.from(new Set([...Object.keys(oldObj || {}), ...Object.keys(newObj || {})]));
  const diffs = [];
  keys.forEach((k) => {
    if (k === 'photoUrl' || k === 'evidenceUrl') return;
    const o = oldObj?.[k];
    const n = newObj?.[k];
    if (String(o ?? '') !== String(n ?? '')) {
      diffs.push({
        field: k,
        label: FIELD_LABELS[k] || k,
        oldVal: o === undefined || o === '' ? '(Trống)' : String(o),
        newVal: n === undefined || n === '' ? '(Trống)' : String(n)
      });
    }
  });
  return diffs;
}

// Khởi tạo dữ liệu mẫu phong phú trải đều 7 ngày để 4 biểu đồ hiển thị sinh động ngay lập tức
function createInitialRecords() {
  return [
    {
      id: 'REC-20261127-001',
      type: 'CHECKIN',
      createdAt: isoDaysAgo(0, 8, 4),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.76624, lng: 106.68745, distanceMeters: 11, verified: true },
      integrityHash: '0x9A1C22E7B',
      editCount: 0,
      payload: {
        action: 'CHECKIN',
        note: 'Check-in đầu ca sáng, đồng phục chuẩn, quầy sữa đã sắp xếp gọn gàng.',
        photoUrl: createWatermarkedSvg(
          'CHECK-IN ĐẦU CA SÁNG',
          'Nguyễn Thảo Vy (PG01)',
          'Co.opmart Cống Quỳnh',
          '10.76624, 106.68745 (11m)',
          formatDateTime(isoDaysAgo(0, 8, 4))
        )
      },
      evaluations: [
        {
          id: 'EV-101',
          rating: 5,
          comment: 'Đúng giờ, quầy kệ trưng bày đẹp và sạch sẽ.',
          evaluator: 'Trần Quốc Bảo (MGR01)',
          createdAt: isoDaysAgo(0, 8, 35)
        }
      ]
    },
    {
      id: 'REC-20261127-002',
      type: 'INVENTORY',
      createdAt: isoDaysAgo(0, 9, 20),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.76621, lng: 106.68741, distanceMeters: 8, verified: true },
      integrityHash: '0x5F4D81E7B',
      editCount: 0,
      payload: {
        barcode: '8934563123456',
        sku: 'SKU-ST180-CD',
        productName: 'Sữa tươi tiệt trùng Có đường 180ml',
        stockQty: 46,
        facingCount: 8,
        expiryDate: '2027-03-20',
        status: 'NORMAL',
        note: 'Tồn kho ổn định, đủ bán cuối tuần.'
      },
      evaluations: [
        {
          id: 'EV-102',
          rating: 5,
          comment: 'Kiểm kê chính xác, số mặt trưng bày đạt chuẩn.',
          evaluator: 'Trần Quốc Bảo (MGR01)',
          createdAt: isoDaysAgo(0, 9, 45)
        }
      ]
    },
    {
      id: 'REC-20261127-003',
      type: 'COMPETITOR',
      createdAt: isoDaysAgo(0, 10, 15),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.76628, lng: 106.68749, distanceMeters: 16, verified: true },
      integrityHash: '0x7D9E14E7B',
      editCount: 0,
      payload: {
        brand: 'TH True Milk',
        promoType: 'Giảm giá trực tiếp 15%',
        sellingPrice: '31.500đ / lốc',
        details: 'Dựng ụ đầu kệ chính, có PG phát mẫu dùng thử cuối tuần.',
        photoUrl: createWatermarkedSvg(
          'ĐỐI THỦ: TH TRUE MILK',
          'Nguyễn Thảo Vy (PG01)',
          'Co.opmart Cống Quỳnh',
          '10.76628, 106.68749',
          formatDateTime(isoDaysAgo(0, 10, 15)),
          '#1e1b4b'
        )
      },
      evaluations: [
        {
          id: 'EV-103',
          rating: 4,
          comment: 'Cập nhật nhanh chương trình đối thủ, cần chụp rõ thêm bảng giá.',
          evaluator: 'Trần Quốc Bảo (MGR01)',
          createdAt: isoDaysAgo(0, 10, 40)
        }
      ]
    },
    {
      id: 'REC-20261126-002',
      type: 'INVENTORY',
      createdAt: isoDaysAgo(1, 14, 10),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.76622, lng: 106.68742, distanceMeters: 9, verified: true },
      integrityHash: '0x4D7B90E7B',
      editCount: 1,
      payload: {
        barcode: '8934563123456',
        sku: 'SKU-ST180-ID',
        productName: 'Sữa tươi tiệt trùng Ít đường 180ml',
        stockQty: 18,
        facingCount: 6,
        expiryDate: '2027-02-18',
        status: 'LOW_STOCK',
        note: 'Hàng bán chạy, tồn dưới ngưỡng 25 lốc cần châm gấp.'
      },
      evaluations: [
        {
          id: 'EV-104',
          rating: 4,
          comment: 'Đã điều chỉnh số tồn kho theo biên bản kiểm kho thực tế.',
          evaluator: 'Trần Quốc Bảo (MGR01)',
          createdAt: isoDaysAgo(1, 16, 0)
        }
      ]
    },
    {
      id: 'REC-20261126-005',
      type: 'CHECKIN',
      createdAt: isoDaysAgo(1, 8, 6),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.76625, lng: 106.68743, distanceMeters: 12, verified: true },
      integrityHash: '0x3C8A44E7B',
      editCount: 0,
      payload: {
        action: 'CHECKIN',
        note: 'Check-in đúng giờ ca sáng.',
        photoUrl: createWatermarkedSvg(
          'CHECK-IN CA SÁNG',
          'Nguyễn Thảo Vy (PG01)',
          'Co.opmart Cống Quỳnh',
          '10.76625, 106.68743 (12m)',
          formatDateTime(isoDaysAgo(1, 8, 6))
        )
      },
      evaluations: []
    },
    {
      id: 'REC-20261125-001',
      type: 'INVENTORY',
      createdAt: isoDaysAgo(2, 11, 0),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.7662, lng: 106.6874, distanceMeters: 6, verified: true },
      integrityHash: '0x1E6B72E7B',
      editCount: 0,
      payload: {
        barcode: '8934563999001',
        sku: 'SKU-SCU100-DAU',
        productName: 'Sữa chua uống Dâu 100ml',
        stockQty: 14,
        facingCount: 4,
        expiryDate: '2027-01-25',
        status: 'LOW_STOCK',
        note: 'Tồn kho thấp, sắp hết hàng trên kệ mát.'
      },
      evaluations: [
        {
          id: 'EV-105',
          rating: 5,
          comment: 'Cảnh báo hàng sắp hết kịp thời.',
          evaluator: 'Trần Quốc Bảo (MGR01)',
          createdAt: isoDaysAgo(2, 12, 10)
        }
      ]
    },
    {
      id: 'REC-20261124-001',
      type: 'INVENTORY',
      createdAt: isoDaysAgo(3, 15, 20),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.76623, lng: 106.68746, distanceMeters: 15, verified: true },
      integrityHash: '0x6B2D93E7B',
      editCount: 0,
      payload: {
        barcode: '8934563999001',
        sku: 'SKU-SCU100-CAM',
        productName: 'Sữa chua uống Cam 100ml',
        stockQty: 34,
        facingCount: 5,
        expiryDate: '2027-02-05',
        status: 'NORMAL',
        note: 'Hàng mới nhập kho sáng nay.'
      },
      evaluations: []
    },
    {
      id: 'REC-20261124-002',
      type: 'COMPETITOR',
      createdAt: isoDaysAgo(3, 16, 10),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.76626, lng: 106.68744, distanceMeters: 14, verified: true },
      integrityHash: '0x8C5F11E7B',
      editCount: 0,
      payload: {
        brand: 'Dutch Lady',
        promoType: 'Mua 2 lốc tặng ly thủy tinh',
        sellingPrice: '29.800đ / lốc',
        details: 'Trưng bày tại khu vực khuyến mãi trung tâm.',
        photoUrl: createWatermarkedSvg(
          'ĐỐI THỦ: DUTCH LADY',
          'Nguyễn Thảo Vy (PG01)',
          'Co.opmart Cống Quỳnh',
          '10.76626, 106.68744',
          formatDateTime(isoDaysAgo(3, 16, 10)),
          '#312e81'
        )
      },
      evaluations: [
        {
          id: 'EV-106',
          rating: 3,
          comment: 'Cần ghi chú thêm thời gian kết thúc chương trình KM.',
          evaluator: 'Trần Quốc Bảo (MGR01)',
          createdAt: isoDaysAgo(3, 17, 5)
        }
      ]
    },
    {
      id: 'REC-20261123-001',
      type: 'CHECKIN',
      createdAt: isoDaysAgo(4, 8, 12),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.76735, lng: 106.6881, distanceMeters: 148, verified: false },
      integrityHash: '0x2A7E85E7B',
      editCount: 0,
      payload: {
        action: 'CHECKIN',
        note: 'Check-in khi đang gửi xe bên ngoài siêu thị (GPS lệch nhẹ).',
        photoUrl: createWatermarkedSvg(
          'CHECK-IN (NGOÀI BÁN KÍNH)',
          'Nguyễn Thảo Vy (PG01)',
          'Co.opmart Cống Quỳnh',
          '10.76735, 106.68810 (148m)',
          formatDateTime(isoDaysAgo(4, 8, 12)),
          '#450a0a'
        )
      },
      evaluations: []
    },
    {
      id: 'REC-20261122-001',
      type: 'INVENTORY',
      createdAt: isoDaysAgo(5, 10, 30),
      storeName: INITIAL_STORE.name,
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      gps: { lat: 10.76621, lng: 106.68743, distanceMeters: 9, verified: true },
      integrityHash: '0x9F1A63E7B',
      editCount: 0,
      payload: {
        barcode: '8934563123456',
        sku: 'SKU-ST180-KD',
        productName: 'Sữa tươi tiệt trùng Không đường 180ml',
        stockQty: 29,
        facingCount: 5,
        expiryDate: '2027-03-10',
        status: 'NORMAL',
        note: 'Kệ đầy đủ, đã xoay date cũ ra ngoài.'
      },
      evaluations: []
    }
  ];
}

function createInitialRequests() {
  return [
    {
      id: 'REQ-261127-01',
      requestType: 'LEAVE',
      leaveSubType: 'Nghỉ ốm',
      applyDate: dateKeyLocal(new Date(Date.now() + 86400000)),
      originalShift: SHIFT_SLOTS[0],
      targetShift: '',
      replacementPg: '',
      reason: 'Bị sốt nhẹ, xin nghỉ buổi sáng đi khám (đã đính kèm giấy khám).',
      status: 'PENDING',
      managerNote: '',
      createdAt: isoDaysAgo(0, 9, 45),
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      integrityHash: '0x7B19D2E7B',
      editCount: 0,
      evidenceUrl: createWatermarkedSvg(
        'MINH CHỨNG: GIẤY KHÁM BỆNH',
        'Nguyễn Thảo Vy (PG01)',
        'Co.opmart Cống Quỳnh',
        'Đã xác thực đính kèm',
        formatDateTime(isoDaysAgo(0, 9, 45)),
        '#1e293b'
      )
    },
    {
      id: 'REQ-261125-02',
      requestType: 'SHIFT_SWAP',
      leaveSubType: '',
      applyDate: dateKeyLocal(new Date(Date.now() - 86400000)),
      originalShift: SHIFT_SLOTS[1],
      targetShift: SHIFT_SLOTS[0],
      replacementPg: 'Phạm Thùy Dương (PG02)',
      reason: 'Đổi sang ca sáng do bận lịch học buổi chiều, PG02 đã đồng ý đi thay.',
      status: 'APPROVED',
      managerNote: 'Đồng ý đổi ca, đã xác nhận với PG02.',
      createdAt: isoDaysAgo(2, 13, 15),
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      integrityHash: '0x3A45F9E7B',
      editCount: 0,
      evidenceUrl: ''
    },
    {
      id: 'REQ-261123-03',
      requestType: 'LEAVE',
      leaveSubType: 'Việc riêng',
      applyDate: dateKeyLocal(new Date(Date.now() - 3 * 86400000)),
      originalShift: SHIFT_SLOTS[2],
      targetShift: '',
      replacementPg: '',
      reason: 'Xin nghỉ đột xuất ca tối thứ 7.',
      status: 'REJECTED',
      managerNote: 'Cuối tuần cao điểm chạy sampling, chưa có nhân sự thay thế.',
      createdAt: isoDaysAgo(4, 10, 0),
      actorSnapshot: {
        id: 'PG01',
        name: 'Nguyễn Thảo Vy',
        role: 'PG',
        outlet: INITIAL_STORE.name,
        manager: 'Trần Quốc Bảo (MGR01)'
      },
      integrityHash: '0x6C82B1E7B',
      editCount: 0,
      evidenceUrl: ''
    }
  ];
}

function createInitialAuditTrails() {
  return [
    {
      trailId: 'TRL-261126-001',
      targetTable: 'inventory_logs',
      targetRecordId: 'REC-20261126-002',
      recordSummary: 'Kiểm kê [SKU-ST180-ID] tại Co.opmart Cống Quỳnh',
      editedBy: 'Lê Minh Quân (ADM01)',
      oldValues: { stockQty: 180, status: 'NORMAL' },
      newValues: { stockQty: 18, status: 'LOW_STOCK' },
      changedFields: [
        { field: 'stockQty', label: 'Tồn kho thực tế', oldVal: '180', newVal: '18' },
        { field: 'status', label: 'Trạng thái', oldVal: 'NORMAL', newVal: 'LOW_STOCK' }
      ],
      reason: 'PG bấm nhầm dư số 0 (180 thay vì 18 lốc). Đã đối chiếu biên bản kiểm kho siêu thị.',
      timestamp: isoDaysAgo(1, 15, 5),
      trailHash: '0xA91F88E7B'
    }
  ];
}

// ============================================================================
// 2. ỨNG DỤNG CHÍNH (MAIN APP)
// ============================================================================

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState('checkin');
  const [store, setStore] = useState(INITIAL_STORE);
  const [records, setRecords] = useState(() => createInitialRecords());
  const [requests, setRequests] = useState(() => createInitialRequests());
  const [auditTrails, setAuditTrails] = useState(() => createInitialAuditTrails());

  // Đăng nhập thủ công
  const [loginMethod, setLoginMethod] = useState('email');
  const [loginId, setLoginId] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginRole, setLoginRole] = useState('pg');

  // Toast thông báo (tuyệt đối không dùng alert/confirm)
  const [toast, setToast] = useState(null);

  // Modals Cách 2 (Super Admin Edit & Diff Viewer)
  const [editTarget, setEditTarget] = useState(null);
  const [diffRecordId, setDiffRecordId] = useState(null);

  const toastTimerRef = useRef(null);
  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const pendingReqCount = useMemo(
    () => requests.filter((r) => r.status === 'PENDING').length,
    [requests]
  );

  // Đăng nhập 1 chạm
  const handleDemoLogin = (roleKey) => {
    const u = DEMO_USERS[roleKey];
    setCurrentUser(u);
    setActiveTab(roleKey === 'pg' ? 'checkin' : 'reports');
    showToast(`Đăng nhập thành công: ${u.name} (${u.roleLabel})`);
  };

  // Đăng nhập Email / SĐT
  const handleManualLogin = (e) => {
    e.preventDefault();
    if (!loginId.trim() || !loginPass.trim()) {
      showToast('Vui lòng nhập đầy đủ Email/SĐT và mật khẩu.', 'error');
      return;
    }
    const base = DEMO_USERS[loginRole];
    setCurrentUser({
      ...base,
      email: loginMethod === 'email' ? loginId.trim() : base.email,
      phone: loginMethod === 'phone' ? loginId.trim() : base.phone
    });
    setActiveTab(loginRole === 'pg' ? 'checkin' : 'reports');
    showToast(`Chào mừng ${base.name} quay trở lại!`);
  };

  // Chuyển vai trò nhanh trên top bar
  const handleSwitchRole = (roleKey) => {
    const next = DEMO_USERS[roleKey];
    setCurrentUser(next);
    if (roleKey === 'pg' && activeTab === 'reports') setActiveTab('checkin');
    if (roleKey !== 'pg' && activeTab === 'checkin') setActiveTab('reports');
    showToast(`Đã chuyển vai trò: ${next.roleLabel}`, 'info');
  };

  // Thêm bản ghi bất biến mới
  const addRecord = (type, payload, gpsInfo) => {
    const now = new Date().toISOString();
    const id = `REC-${dateKeyLocal(now).replace(/-/g, '')}-${String(Math.floor(Math.random() * 900) + 100)}`;
    const newRec = {
      id,
      type,
      createdAt: now,
      storeName: store.name,
      actorSnapshot: {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
        outlet: store.name,
        manager: `${store.currentManager.name} (${store.currentManager.id})`
      },
      gps: gpsInfo || { lat: store.lat, lng: store.lng, distanceMeters: 10, verified: true },
      integrityHash: generateHash(JSON.stringify({ id, type, payload, now })),
      editCount: 0,
      payload,
      evaluations: []
    };
    setRecords((prev) => [newRec, ...prev]);
    showToast(`Đã lưu bản ghi bất biến #${id}`);
  };

  // Đánh giá 1-5 sao (Append-only)
  const handleAddEvaluation = (recordId, rating, comment) => {
    if (!comment.trim()) {
      showToast('Vui lòng nhập nhận xét đánh giá.', 'error');
      return;
    }
    const ev = {
      id: `EV-${Date.now().toString().slice(-4)}`,
      rating,
      comment: comment.trim(),
      evaluator: `${currentUser.name} (${currentUser.id})`,
      createdAt: new Date().toISOString()
    };
    setRecords((prev) =>
      prev.map((r) => (r.id === recordId ? { ...r, evaluations: [ev, ...r.evaluations] } : r))
    );
    showToast('Đã ghi nhận đánh giá quản lý (Append-only).');
  };

  // Tạo đơn Nghỉ phép / Đổi ca
  const handleCreateRequest = (data) => {
    const now = new Date().toISOString();
    const id = `REQ-${Date.now().toString().slice(-6)}`;
    const req = {
      id,
      ...data,
      status: 'PENDING',
      managerNote: '',
      createdAt: now,
      actorSnapshot: {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
        outlet: store.name,
        manager: `${store.currentManager.name} (${store.currentManager.id})`
      },
      integrityHash: generateHash(JSON.stringify({ id, data, now })),
      editCount: 0
    };
    setRequests((prev) => [req, ...prev]);
    showToast(`Đã gửi đơn #${id} chờ Quản lý duyệt.`);
  };

  // PG hủy đơn chờ duyệt (Append-only status)
  const handleCancelRequest = (reqId) => {
    setRequests((prev) =>
      prev.map((r) => (r.id === reqId ? { ...r, status: 'CANCELLED' } : r))
    );
    showToast(`Đã chuyển đơn #${reqId} sang trạng thái Đã hủy.`, 'info');
  };

  // Quản lý duyệt / từ chối đơn
  const handleManagerRequestDecision = (reqId, status, note) => {
    if (status === 'REJECTED' && !note.trim()) {
      showToast('Bắt buộc nhập lý do khi từ chối đơn!', 'error');
      return;
    }
    setRequests((prev) =>
      prev.map((r) =>
        r.id === reqId
          ? {
              ...r,
              status,
              managerNote: note.trim() || 'Đã phê duyệt theo quy định.'
            }
          : r
      )
    );
    showToast(status === 'APPROVED' ? `Đã phê duyệt đơn #${reqId}` : `Đã từ chối đơn #${reqId}`);
  };

  // CÁCH 2: Super Admin UPDATE trực tiếp + Trigger ghi khóa cứng vào audit_trails
  const handleSuperAdminSave = (table, id, updatedObj, reason) => {
    if (currentUser?.role !== 'SUPER_ADMIN') {
      showToast('RLS từ chối: Chỉ Super Admin mới có quyền UPDATE!', 'error');
      return;
    }
    if (!reason.trim()) {
      showToast('Trigger DB từ chối: Bắt buộc nhập lý do chỉnh sửa!', 'error');
      return;
    }

    const now = new Date().toISOString();
    const trailId = `TRL-${Date.now().toString().slice(-6)}`;

    if (table === 'records') {
      const target = records.find((r) => r.id === id);
      if (!target) return;
      const oldValues = { ...target.payload };
      const newValues = { ...target.payload, ...updatedObj };
      const changedFields = computeDiffs(oldValues, newValues);
      if (changedFields.length === 0) {
        showToast('Chưa có thay đổi nào để lưu.', 'info');
        return;
      }

      setRecords((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                payload: newValues,
                editCount: (r.editCount || 0) + 1,
                integrityHash: generateHash(JSON.stringify({ id, newValues, now }))
              }
            : r
        )
      );

      setAuditTrails((prev) => [
        {
          trailId,
          targetTable: target.type === 'INVENTORY' ? 'inventory_logs' : 'field_records',
          targetRecordId: id,
          recordSummary: `${target.type} tại ${target.storeName}`,
          editedBy: `${currentUser.name} (${currentUser.id})`,
          oldValues,
          newValues,
          changedFields,
          reason: reason.trim(),
          timestamp: now,
          trailHash: generateHash(JSON.stringify({ trailId, id, oldValues, newValues, now }))
        },
        ...prev
      ]);
      showToast(`Đã UPDATE #${id} & Trigger khóa vết ${trailId}!`);
      setEditTarget(null);
    } else {
      const target = requests.find((r) => r.id === id);
      if (!target) return;
      const oldValues = {
        applyDate: target.applyDate,
        originalShift: target.originalShift,
        status: target.status,
        reason: target.reason
      };
      const newValues = { ...oldValues, ...updatedObj };
      const changedFields = computeDiffs(oldValues, newValues);
      if (changedFields.length === 0) {
        showToast('Chưa có thay đổi nào để lưu.', 'info');
        return;
      }

      setRequests((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                ...updatedObj,
                editCount: (r.editCount || 0) + 1,
                integrityHash: generateHash(JSON.stringify({ id, newValues, now }))
              }
            : r
        )
      );

      setAuditTrails((prev) => [
        {
          trailId,
          targetTable: 'leave_shift_requests',
          targetRecordId: id,
          recordSummary: `Đơn ${target.requestType === 'LEAVE' ? 'Nghỉ phép' : 'Đổi ca'} của ${target.actorSnapshot.name}`,
          editedBy: `${currentUser.name} (${currentUser.id})`,
          oldValues,
          newValues,
          changedFields,
          reason: reason.trim(),
          timestamp: now,
          trailHash: generateHash(JSON.stringify({ trailId, id, oldValues, newValues, now }))
        },
        ...prev
      ]);
      showToast(`Đã UPDATE đơn #${id} & Trigger khóa vết ${trailId}!`);
      setEditTarget(null);
    }
  };

  // Xuất CSV UTF-8 BOM cho Excel tiếng Việt
  const downloadCSV = (filename, headers, rows) => {
    try {
      const csv =
        '\uFEFF' +
        [
          headers.join(','),
          ...rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
        ].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Đã xuất tệp ${filename}`);
    } catch {
      showToast('Trình duyệt không hỗ trợ tải trực tiếp.', 'error');
    }
  };

  const handleExportRecordsCSV = () => {
    const headers = [
      'Mã bản ghi',
      'Loại nghiệp vụ',
      'Thời gian',
      'Nhân sự (Snapshot)',
      'Điểm bán',
      'GPS hợp lệ',
      'Số lần sửa',
      'Integrity Hash'
    ];
    const rows = records.map((r) => [
      r.id,
      r.type,
      formatDateTime(r.createdAt),
      `${r.actorSnapshot.name} (${r.actorSnapshot.id})`,
      r.storeName,
      r.gps?.verified ? 'Hợp lệ' : 'Ngoài bán kính',
      r.editCount || 0,
      r.integrityHash
    ]);
    downloadCSV(`FieldForce_BaoCao_${dateKeyLocal(new Date())}.csv`, headers, rows);
  };

  const handleExportAuditCSV = () => {
    const headers = [
      'Trail ID',
      'Bảng dữ liệu',
      'Mã bản ghi',
      'Người chỉnh sửa',
      'Thời gian',
      'Chi tiết thay đổi (OLD -> NEW)',
      'Lý do chỉnh sửa',
      'Trail Hash'
    ];
    const rows = auditTrails.map((t) => [
      t.trailId,
      t.targetTable,
      t.targetRecordId,
      t.editedBy,
      formatDateTime(t.timestamp),
      t.changedFields.map((d) => `${d.label}: ${d.oldVal} -> ${d.newVal}`).join(' | '),
      t.reason,
      t.trailHash
    ]);
    downloadCSV(`FieldForce_AuditTrails_${dateKeyLocal(new Date())}.csv`, headers, rows);
  };

  // ==========================================================================
  // MÀN HÌNH ĐĂNG NHẬP
  // ==========================================================================
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden">
          <div className="bg-gradient-to-br from-indigo-700 via-indigo-800 to-slate-900 p-6 text-white">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-semibold mb-3">
              <Shield className="w-3.5 h-3.5 text-emerald-300" />
              FieldForce Pro • Enterprise Mobile App
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">Quản lý PG / PC Hiện trường</h1>
            <p className="text-xs text-indigo-200 mt-1">
              GPS Watermark • Barcode đa SKU • Biểu đồ KPI & Audit Trails
            </p>
          </div>

          <div className="p-5 space-y-5">
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Đăng nhập Demo 1 chạm (3 vai trò)
              </div>

              <button
                type="button"
                onClick={() => handleDemoLogin('pg')}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-left shadow-sm transition"
              >
                <div>
                  <div className="text-sm font-bold">Nhân viên PG / PC</div>
                  <div className="text-[11px] text-indigo-100">
                    Nguyễn Thảo Vy (PG01) • Co.opmart Cống Quỳnh
                  </div>
                </div>
                <User className="w-5 h-5 text-indigo-200 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleDemoLogin('manager')}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-left shadow-sm transition"
              >
                <div>
                  <div className="text-sm font-bold">Quản lý khu vực</div>
                  <div className="text-[11px] text-slate-300">
                    Trần Quốc Bảo (MGR01) • Khu vực TP.HCM
                  </div>
                </div>
                <BarChart3 className="w-5 h-5 text-sky-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleDemoLogin('super_admin')}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-left shadow-sm transition"
              >
                <div>
                  <div className="text-sm font-extrabold">Super Admin (Kiểm soát nội bộ)</div>
                  <div className="text-[11px] text-slate-900/80 font-medium">
                    Lê Minh Quân (ADM01) • Đặc quyền UPDATE & Audit
                  </div>
                </div>
                <Shield className="w-5 h-5 text-slate-900 shrink-0" />
              </button>
            </div>

            <form onSubmit={handleManualLogin} className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex gap-2 bg-slate-100 p-1 rounded-xl text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setLoginMethod('email')}
                  className={`flex-1 py-1.5 rounded-lg transition ${
                    loginMethod === 'email' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Email công ty
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMethod('phone')}
                  className={`flex-1 py-1.5 rounded-lg transition ${
                    loginMethod === 'phone' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Số điện thoại
                </button>
              </div>

              <input
                type={loginMethod === 'email' ? 'email' : 'tel'}
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder={loginMethod === 'email' ? 'vy.pg01@fieldforce.vn' : '0908 123 456'}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm"
              />
              <input
                type="password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="Mật khẩu hoặc mã OTP"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm"
              />

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-semibold">Vai trò:</span>
                <div className="flex gap-1">
                  {[
                    { k: 'pg', l: 'PG/PC' },
                    { k: 'manager', l: 'Quản lý' },
                    { k: 'super_admin', l: 'Super Admin' }
                  ].map((r) => (
                    <button
                      key={r.k}
                      type="button"
                      onClick={() => setLoginRole(r.k)}
                      className={`px-2.5 py-1 rounded-lg font-bold border ${
                        loginRole === r.k
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {r.l}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-sm font-bold transition"
              >
                Đăng nhập tài khoản
              </button>
            </form>
          </div>
        </div>
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  // ==========================================================================
  // GIAO DIỆN CHÍNH MOBILE-FIRST
  // ==========================================================================
  const navTabs = [
    { id: 'checkin', label: 'Chấm công', icon: MapPin },
    { id: 'inventory', label: 'Kiểm kê', icon: Barcode },
    { id: 'competitor', label: 'Đối thủ', icon: Tag },
    { id: 'requests', label: 'Đơn từ', icon: Calendar, badge: pendingReqCount },
    { id: 'reports', label: 'Báo cáo', icon: BarChart3 },
    { id: 'system', label: 'Hệ thống', icon: Shield }
  ];

  return (
    <div className="min-h-screen bg-slate-200 flex justify-center">
      <div className="w-full max-w-md mx-auto shadow-xl min-h-screen bg-slate-50 flex flex-col relative">
        {/* Top Header */}
        <header className="bg-indigo-900 text-white px-4 py-3 flex items-center justify-between sticky top-0 z-20">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm truncate">{currentUser.name}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-extrabold shrink-0 ${
                  currentUser.role === 'SUPER_ADMIN'
                    ? 'bg-amber-400 text-slate-950'
                    : currentUser.role === 'MANAGER'
                    ? 'bg-sky-400 text-slate-950'
                    : 'bg-emerald-400 text-slate-950'
                }`}
              >
                {currentUser.role === 'SUPER_ADMIN'
                  ? 'SUPER ADMIN'
                  : currentUser.role === 'MANAGER'
                  ? 'QUẢN LÝ'
                  : 'PG / PC'}
              </span>
            </div>
            <div className="text-[11px] text-indigo-200 truncate">
              {currentUser.id} • {store.name}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCurrentUser(null)}
            title="Đăng xuất"
            className="p-2 rounded-xl bg-white/10 hover:bg-rose-500/80 transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </header>

        {/* Thanh chuyển đổi nhanh 3 vai trò */}
        <div className="bg-slate-900 px-3 py-1.5 flex items-center gap-2 border-b border-slate-800 sticky top-[58px] z-20">
          <span className="text-[10px] font-bold uppercase text-slate-400 shrink-0">Vai trò:</span>
          <div className="grid grid-cols-3 gap-1 flex-1">
            {[
              { k: 'pg', r: 'PG', l: 'PG / PC' },
              { k: 'manager', r: 'MANAGER', l: 'Quản lý' },
              { k: 'super_admin', r: 'SUPER_ADMIN', l: 'Super Admin' }
            ].map((item) => {
              const active = currentUser.role === item.r;
              return (
                <button
                  key={item.k}
                  type="button"
                  onClick={() => handleSwitchRole(item.k)}
                  className={`py-1 px-2 rounded-lg text-[11px] font-bold transition ${
                    active
                      ? item.r === 'SUPER_ADMIN'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-indigo-500 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {item.l}
                </button>
              );
            })}
          </div>
        </div>

        {/* Nội dung các Tab */}
        <main className="flex-1 p-3.5 pb-24 space-y-4 overflow-y-auto">
          {activeTab === 'checkin' && (
            <CheckInTab user={currentUser} store={store} onSave={addRecord} showToast={showToast} />
          )}

          {activeTab === 'inventory' && (
            <InventoryTab onSave={addRecord} showToast={showToast} />
          )}

          {activeTab === 'competitor' && (
            <CompetitorTab user={currentUser} store={store} onSave={addRecord} showToast={showToast} />
          )}

          {activeTab === 'requests' && (
            <RequestsTab
              user={currentUser}
              store={store}
              requests={requests}
              onCreate={handleCreateRequest}
              onCancel={handleCancelRequest}
              onDecision={handleManagerRequestDecision}
              onSuperAdminEdit={(item) => setEditTarget({ table: 'requests', item })}
              onViewDiff={(id) => setDiffRecordId(id)}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsDashboardTab
              user={currentUser}
              records={records}
              requests={requests}
              auditTrails={auditTrails}
              onEvaluate={handleAddEvaluation}
              onExportRecords={handleExportRecordsCSV}
              onExportAudit={handleExportAuditCSV}
              onSuperAdminEdit={(item) => setEditTarget({ table: 'records', item })}
              onViewDiff={(id) => setDiffRecordId(id)}
            />
          )}

          {activeTab === 'system' && (
            <SystemTab
              store={store}
              setStore={setStore}
              records={records}
              auditTrails={auditTrails}
              onExportAudit={handleExportAuditCSV}
              showToast={showToast}
            />
          )}
        </main>

        {/* Bottom Navigation */}
        <nav className="fixed bottom-0 w-full max-w-md bg-white border-t border-slate-200 px-1 py-1.5 grid grid-cols-6 z-20">
          {navTabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`relative flex flex-col items-center justify-center py-1 rounded-xl transition ${
                  active ? 'text-indigo-700 bg-indigo-50 font-bold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] mt-0.5 truncate">{t.label}</span>
                {t.badge > 0 && (
                  <span className="absolute top-0.5 right-2 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Modals Cách 2 */}
        {editTarget && (
          <SuperAdminEditModal
            target={editTarget}
            onClose={() => setEditTarget(null)}
            onSave={handleSuperAdminSave}
          />
        )}

        {diffRecordId && (
          <DiffModal
            recordId={diffRecordId}
            auditTrails={auditTrails}
            onClose={() => setDiffRecordId(null)}
          />
        )}

        {toast && <ToastBanner toast={toast} />}
      </div>
    </div>
  );
}

// ============================================================================
// 3. TAB 1: CHẤM CÔNG GPS + CAMERA + WATERMARK
// ============================================================================

function CheckInTab({ user, store, onSave, showToast }) {
  const [actionType, setActionType] = useState('CHECKIN');
  const [gps, setGps] = useState({
    lat: store.lat,
    lng: store.lng,
    distanceMeters: 12,
    verified: true,
    source: 'Demo Co.opmart Cống Quỳnh'
  });
  const [locating, setLocating] = useState(false);
  const [photoUrl, setPhotoUrl] = useState('');
  const [note, setNote] = useState('');
  const fileInputRef = useRef(null);

  const handleRealGps = () => {
    if (!navigator.geolocation) {
      showToast('Trình duyệt không hỗ trợ GPS. Đã dùng tọa độ Demo.', 'info');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        const dist = haversineMeters(lat, lng, store.lat, store.lng);
        setGps({
          lat,
          lng,
          distanceMeters: dist,
          verified: dist <= store.radiusMeters,
          source: 'GPS thiết bị thực tế'
        });
        setLocating(false);
        showToast(`Đã lấy GPS thực tế (cách điểm bán ${dist}m).`, dist <= store.radiusMeters ? 'success' : 'info');
      },
      () => {
        setLocating(false);
        handleDemoGps();
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const handleDemoGps = () => {
    const dist = Math.floor(Math.random() * 40) + 8;
    setGps({
      lat: Number((store.lat + (Math.random() - 0.5) * 0.0003).toFixed(5)),
      lng: Number((store.lng + (Math.random() - 0.5) * 0.0003).toFixed(5)),
      distanceMeters: dist,
      verified: dist <= store.radiusMeters,
      source: 'Demo Co.opmart Cống Quỳnh'
    });
    showToast(`GPS Demo: cách điểm bán ${dist}m (Trong bán kính ${store.radiusMeters}m)`);
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoUrl(String(reader.result || ''));
      showToast('Đã tải ảnh hiện trường kèm lớp Watermark chống giả mạo.');
    };
    reader.readAsDataURL(file);
  };

  const handleDemoPhoto = () => {
    const url = createWatermarkedSvg(
      actionType === 'CHECKIN' ? 'CHECK-IN HIỆN TRƯỜNG' : 'CHECK-OUT KẾT CA',
      `${user.name} (${user.id})`,
      store.name,
      `${gps.lat}, ${gps.lng} (${gps.distanceMeters}m)`,
      new Date().toLocaleString('vi-VN')
    );
    setPhotoUrl(url);
    showToast('Đã chụp ảnh mẫu có Watermark thời gian & GPS.');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!photoUrl) {
      showToast('Vui lòng chụp hoặc tải ảnh hiện trường trước khi gửi!', 'error');
      return;
    }
    onSave(
      actionType,
      { action: actionType, note: note.trim() || 'Chấm công hiện trường.', photoUrl },
      gps
    );
    setPhotoUrl('');
    setNote('');
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <MapPin className="w-4 h-4 text-indigo-600" />
            Định vị GPS & Geofence ({store.radiusMeters}m)
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={handleRealGps}
              disabled={locating}
              className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-bold flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${locating ? 'animate-spin' : ''}`} />
              GPS thật
            </button>
            <button
              type="button"
              onClick={handleDemoGps}
              className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold"
            >
              Demo
            </button>
          </div>
        </div>

        <div
          className={`rounded-xl p-3 text-xs space-y-1 border ${
            gps.verified
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          <div className="flex items-center justify-between font-bold">
            <span className="flex items-center gap-1">
              {gps.verified ? <CheckCircle className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              {gps.verified ? 'Trong phạm vi Geofence' : 'Ngoài bán kính Geofence'}
            </span>
            <span>
              {gps.distanceMeters}m / {store.radiusMeters}m
            </span>
          </div>
          <div className="font-mono text-[11px] opacity-90">
            {gps.lat}, {gps.lng} • {gps.source}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setActionType('CHECKIN')}
            className={`py-2 rounded-xl text-xs font-bold border transition ${
              actionType === 'CHECKIN'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            Check-in Vào ca
          </button>
          <button
            type="button"
            onClick={() => setActionType('CHECKOUT')}
            className={`py-2 rounded-xl text-xs font-bold border transition ${
              actionType === 'CHECKOUT'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            Check-out Kết ca
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoUpload}
          className="hidden"
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="py-2.5 rounded-xl border border-indigo-300 bg-indigo-50 text-indigo-700 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Camera className="w-4 h-4" /> Chụp / Tải ảnh
          </button>
          <button
            type="button"
            onClick={handleDemoPhoto}
            className="py-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-700 text-xs font-bold"
          >
            Ảnh mẫu (Demo)
          </button>
        </div>

        {photoUrl && (
          <div className="relative rounded-xl overflow-hidden border border-slate-200">
            <img src={photoUrl} alt="Ảnh chấm công" className="w-full max-h-56 object-cover" />
            <div className="absolute bottom-0 inset-x-0 bg-slate-950/75 text-white px-2.5 py-1.5 text-[10px] font-mono">
              {user.id} • {store.name} • {gps.lat}, {gps.lng}
            </div>
          </div>
        )}

        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú tình trạng quầy kệ, đồng phục..."
          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        />

        <button
          type="submit"
          className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm transition"
        >
          Xác nhận {actionType === 'CHECKIN' ? 'Check-in' : 'Check-out'}
        </button>
      </div>
    </form>
  );
}

// ============================================================================
// 4. TAB 2: KIỂM KÊ BARCODE (1 BARCODE -> NHIỀU SKU)
// ============================================================================

function InventoryTab({ onSave, showToast }) {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [pickerList, setPickerList] = useState(null);
  const [selectedSku, setSelectedSku] = useState(null);
  const [stockQty, setStockQty] = useState('28');
  const [facingCount, setFacingCount] = useState('6');
  const [expiryDate, setExpiryDate] = useState('2027-03-15');
  const [note, setNote] = useState('');

  const handleLookupBarcode = (code) => {
    const clean = (code || barcodeInput).trim();
    setBarcodeInput(clean);
    const list = BARCODE_CATALOG[clean];
    if (!list) {
      showToast('Không tìm thấy mã vạch. Hãy bấm 1 trong 2 mã mẫu bên dưới.', 'error');
      return;
    }
    setPickerList({ barcode: clean, items: list });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!selectedSku) {
      showToast('Vui lòng quét barcode và chọn đúng biến thể SKU.', 'error');
      return;
    }
    const qty = Math.max(0, Number(stockQty) || 0);
    onSave('INVENTORY', {
      barcode: selectedSku.barcode,
      sku: selectedSku.sku,
      productName: selectedSku.name,
      stockQty: qty,
      facingCount: Math.max(0, Number(facingCount) || 0),
      expiryDate,
      status: qty === 0 ? 'OOS' : qty < 25 ? 'LOW_STOCK' : 'NORMAL',
      note: note.trim()
    });
    setSelectedSku(null);
    setNote('');
  };

  return (
    <div className="space-y-3.5">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <Barcode className="w-4 h-4 text-indigo-600" />
          Kiểm kê Barcode thông minh (Đa mã SKU)
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            placeholder="Nhập hoặc quét mã vạch..."
            className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono"
          />
          <button
            type="button"
            onClick={() => handleLookupBarcode(barcodeInput)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
          >
            Tra cứu
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-500">
            Bấm nhanh mã vạch mẫu để mở danh sách chọn SKU:
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleLookupBarcode('8934563123456')}
              className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-left hover:bg-indigo-100 transition"
            >
              <div className="font-mono text-xs font-bold text-indigo-800">8934563123456</div>
              <div className="text-[10px] text-indigo-600 mt-0.5">3 biến thể Sữa tươi 180ml</div>
            </button>
            <button
              type="button"
              onClick={() => handleLookupBarcode('8934563999001')}
              className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-left hover:bg-emerald-100 transition"
            >
              <div className="font-mono text-xs font-bold text-emerald-800">8934563999001</div>
              <div className="text-[10px] text-emerald-600 mt-0.5">2 biến thể Sữa chua 100ml</div>
            </button>
          </div>
        </div>
      </div>

      {selectedSku && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border-2 border-indigo-200 p-4 shadow-sm space-y-3"
        >
          <div className="bg-indigo-50 rounded-xl p-2.5 flex items-start gap-2">
            <Package className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
            <div>
              <div className="text-[10px] font-mono font-bold text-indigo-700">
                {selectedSku.sku} • Barcode: {selectedSku.barcode}
              </div>
              <div className="text-xs font-bold text-slate-900 mt-0.5">{selectedSku.name}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tồn kho thực tế</label>
              <input
                type="number"
                min="0"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Số mặt trưng bày</label>
              <input
                type="number"
                min="0"
                value={facingCount}
                onChange={(e) => setFacingCount(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Hạn sử dụng gần nhất</label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
            />
          </div>

          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú tồn kho / yêu cầu châm hàng..."
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
          />

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold"
          >
            Lưu kiểm kê SKU (Cập nhật Biểu đồ tồn kho)
          </button>
        </form>
      )}

      {/* Modal chọn biến thể SKU khi 1 Barcode trùng nhiều sản phẩm */}
      {pickerList && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-end sm:items-center justify-center p-3">
          <div className="bg-white w-full max-w-md rounded-2xl p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-indigo-600 uppercase">
                  1 Barcode khớp {pickerList.items.length} sản phẩm
                </div>
                <div className="text-sm font-bold text-slate-900 font-mono">{pickerList.barcode}</div>
              </div>
              <button
                type="button"
                onClick={() => setPickerList(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {pickerList.items.map((item) => (
                <button
                  key={item.sku}
                  type="button"
                  onClick={() => {
                    setSelectedSku({ ...item, barcode: pickerList.barcode });
                    setPickerList(null);
                  }}
                  className="w-full p-3 rounded-xl border border-slate-200 hover:border-indigo-500 hover:bg-indigo-50 text-left transition flex items-center justify-between"
                >
                  <div>
                    <div className="text-[11px] font-mono font-bold text-indigo-700">{item.sku}</div>
                    <div className="text-xs font-bold text-slate-900">{item.name}</div>
                    <div className="text-[11px] text-slate-500">{item.variant}</div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. TAB 3: BÁO CÁO KHUYẾN MÃI ĐỐI THỦ
// ============================================================================

function CompetitorTab({ user, store, onSave, showToast }) {
  const [brand, setBrand] = useState('TH True Milk');
  const [promoType, setPromoType] = useState('Giảm giá trực tiếp 15%');
  const [sellingPrice, setSellingPrice] = useState('31.000đ / lốc');
  const [details, setDetails] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const fileRef = useRef(null);

  const handleUpload = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setPhotoUrl(String(reader.result || ''));
    reader.readAsDataURL(f);
  };

  const handleDemoPhoto = () => {
    setPhotoUrl(
      createWatermarkedSvg(
        `ĐỐI THỦ: ${brand.toUpperCase()}`,
        `${user.name} (${user.id})`,
        store.name,
        `${store.lat}, ${store.lng}`,
        new Date().toLocaleString('vi-VN'),
        '#312e81'
      )
    );
    showToast('Đã chụp ảnh quầy kệ đối thủ (Demo).');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!photoUrl) {
      showToast('Vui lòng chụp hoặc tải ảnh trưng bày đối thủ.', 'error');
      return;
    }
    onSave('COMPETITOR', {
      brand,
      promoType,
      sellingPrice,
      details: details.trim() || 'Trưng bày nổi bật tại đầu kệ.',
      photoUrl
    });
    setPhotoUrl('');
    setDetails('');
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
        <Tag className="w-4 h-4 text-rose-600" />
        Báo cáo Chương trình Khuyến mãi Đối thủ
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">Thương hiệu</label>
          <select
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
          >
            <option>TH True Milk</option>
            <option>Dutch Lady</option>
            <option>Nutifood</option>
            <option>Dalatmilk</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">Giá bán KM</label>
          <input
            type="text"
            value={sellingPrice}
            onChange={(e) => setSellingPrice(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
          />
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-bold text-slate-600 mb-1">Hình thức khuyến mãi</label>
        <input
          type="text"
          value={promoType}
          onChange={(e) => setPromoType(e.target.value)}
          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        />
      </div>

      <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={handleUpload} className="hidden" />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="py-2.5 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <Camera className="w-4 h-4" /> Chụp ảnh
        </button>
        <button
          type="button"
          onClick={handleDemoPhoto}
          className="py-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-700 text-xs font-bold"
        >
          Ảnh mẫu (Demo)
        </button>
      </div>

      {photoUrl && <img src={photoUrl} alt="Ảnh đối thủ" className="w-full rounded-xl border border-slate-200" />}

      <textarea
        rows={2}
        value={details}
        onChange={(e) => setDetails(e.target.value)}
        placeholder="Mô tả vị trí trưng bày, quà tặng kèm, thời gian áp dụng..."
        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
      />

      <button
        type="submit"
        className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold"
      >
        Gửi báo cáo đối thủ
      </button>
    </form>
  );
}

// ============================================================================
// 6. TAB 4: ĐƠN NGHỈ PHÉP & ĐỔI CA
// ============================================================================

function RequestsTab({
  user,
  store,
  requests,
  onCreate,
  onCancel,
  onDecision,
  onSuperAdminEdit,
  onViewDiff
}) {
  const [showForm, setShowForm] = useState(false);
  const [reqType, setReqType] = useState('LEAVE');
  const [leaveSubType, setLeaveSubType] = useState(LEAVE_SUBTYPES[0]);
  const [applyDate, setApplyDate] = useState(dateKeyLocal(new Date(Date.now() + 86400000)));
  const [originalShift, setOriginalShift] = useState(SHIFT_SLOTS[0]);
  const [targetShift, setTargetShift] = useState(SHIFT_SLOTS[1]);
  const [replacementPg, setReplacementPg] = useState(`${REPLACEMENT_PGS[1].name} (${REPLACEMENT_PGS[1].id})`);
  const [reason, setReason] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [rejectNotes, setRejectNotes] = useState({});

  const isManager = user.role === 'MANAGER' || user.role === 'SUPER_ADMIN';
  const isSuperAdmin = user.role === 'SUPER_ADMIN';

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && r.requestType !== typeFilter) return false;
      return true;
    });
  }, [requests, statusFilter, typeFilter]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!reason.trim()) return;
    onCreate({
      requestType: reqType,
      leaveSubType: reqType === 'LEAVE' ? leaveSubType : '',
      applyDate,
      originalShift,
      targetShift: reqType === 'SHIFT_SWAP' ? targetShift : '',
      replacementPg: reqType === 'SHIFT_SWAP' ? replacementPg : '',
      reason: reason.trim(),
      evidenceUrl
    });
    setReason('');
    setEvidenceUrl('');
    setShowForm(false);
  };

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="text-sm font-bold text-slate-900">Đơn Nghỉ phép & Đổi ca</div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> {showForm ? 'Đóng' : 'Tạo đơn'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border-2 border-indigo-200 p-4 space-y-3 shadow-sm">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setReqType('LEAVE')}
              className={`py-2 rounded-xl text-xs font-bold border ${
                reqType === 'LEAVE' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-600'
              }`}
            >
              Xin nghỉ phép
            </button>
            <button
              type="button"
              onClick={() => setReqType('SHIFT_SWAP')}
              className={`py-2 rounded-xl text-xs font-bold border ${
                reqType === 'SHIFT_SWAP' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-600'
              }`}
            >
              Đổi ca / Đi thay
            </button>
          </div>

          {reqType === 'LEAVE' && (
            <select
              value={leaveSubType}
              onChange={(e) => setLeaveSubType(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
            >
              {LEAVE_SUBTYPES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={applyDate}
              onChange={(e) => setApplyDate(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
            />
            <select
              value={originalShift}
              onChange={(e) => setOriginalShift(e.target.value)}
              className="px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
            >
              {SHIFT_SLOTS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>

          {reqType === 'SHIFT_SWAP' && (
            <div className="grid grid-cols-2 gap-2">
              <select
                value={targetShift}
                onChange={(e) => setTargetShift(e.target.value)}
                className="px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              >
                {SHIFT_SLOTS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                value={replacementPg}
                onChange={(e) => setReplacementPg(e.target.value)}
                className="px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              >
                {REPLACEMENT_PGS.map((p) => (
                  <option key={p.id} value={`${p.name} (${p.id})`}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          <textarea
            rows={2}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Nhập lý do chi tiết..."
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
          />

          <button
            type="button"
            onClick={() =>
              setEvidenceUrl(
                createWatermarkedSvg(
                  'ẢNH MINH CHỨNG ĐƠN TỪ',
                  `${user.name} (${user.id})`,
                  store.name,
                  'Đã xác thực đính kèm',
                  new Date().toLocaleString('vi-VN'),
                  '#1e293b'
                )
              )
            }
            className="w-full py-2 rounded-xl border border-dashed border-slate-300 text-xs font-bold text-slate-600"
          >
            + Gắn ảnh minh chứng (Demo)
          </button>

          {evidenceUrl && <img src={evidenceUrl} alt="Minh chứng" className="w-full rounded-xl border" />}

          <button type="submit" className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">
            Gửi đơn chờ duyệt
          </button>
        </form>
      )}

      {/* Bộ lọc trạng thái & loại đơn */}
      <div className="space-y-1.5">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {[
            { k: 'ALL', l: 'Tất cả' },
            { k: 'PENDING', l: 'Chờ duyệt' },
            { k: 'APPROVED', l: 'Đã duyệt' },
            { k: 'REJECTED', l: 'Từ chối' },
            { k: 'CANCELLED', l: 'Đã hủy' }
          ].map((st) => (
            <button
              key={st.k}
              type="button"
              onClick={() => setStatusFilter(st.k)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                statusFilter === st.k
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              {st.l}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 text-[11px]">
          {[
            { k: 'ALL', l: 'Mọi loại đơn' },
            { k: 'LEAVE', l: 'Nghỉ phép' },
            { k: 'SHIFT_SWAP', l: 'Đổi ca' }
          ].map((tp) => (
            <button
              key={tp.k}
              type="button"
              onClick={() => setTypeFilter(tp.k)}
              className={`px-2 py-0.5 rounded-md font-semibold ${
                typeFilter === tp.k ? 'bg-indigo-100 text-indigo-800' : 'text-slate-500'
              }`}
            >
              {tp.l}
            </button>
          ))}
        </div>
      </div>

      {/* Danh sách đơn */}
      <div className="space-y-3">
        {filtered.map((req) => (
          <div key={req.id} className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                {req.requestType === 'LEAVE' ? `Nghỉ phép (${req.leaveSubType || 'Chung'})` : 'Đổi ca'} •{' '}
                {req.applyDate}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  req.status === 'APPROVED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : req.status === 'REJECTED'
                    ? 'bg-rose-100 text-rose-800'
                    : req.status === 'CANCELLED'
                    ? 'bg-slate-200 text-slate-600'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {req.status === 'PENDING'
                  ? 'Chờ duyệt'
                  : req.status === 'APPROVED'
                  ? 'Đã duyệt'
                  : req.status === 'REJECTED'
                  ? 'Từ chối'
                  : 'Đã hủy'}
              </span>
            </div>

            <div className="text-[11px] text-slate-600">
              <strong>NV:</strong> {req.actorSnapshot.name} ({req.actorSnapshot.id}) • <strong>Ca:</strong>{' '}
              {req.originalShift}
              {req.replacementPg && (
                <div>
                  <strong>Đi thay:</strong> {req.replacementPg} ({req.targetShift})
                </div>
              )}
            </div>

            <div className="text-xs text-slate-800 bg-slate-50 p-2 rounded-lg">{req.reason}</div>

            {req.managerNote && (
              <div className="text-[11px] text-indigo-800 bg-indigo-50 p-2 rounded-lg">
                <strong>Phản hồi Quản lý:</strong> {req.managerNote}
              </div>
            )}

            {/* Thanh Cách 2 */}
            <div className="flex items-center justify-between flex-wrap gap-1.5 pt-1">
              {req.editCount > 0 ? (
                <button
                  type="button"
                  onClick={() => onViewDiff(req.id)}
                  className="px-2 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold flex items-center gap-1"
                >
                  <Eye className="w-3 h-3" /> Đã sửa ({req.editCount} lần) • Xem vết OLD/NEW
                </button>
              ) : (
                <span className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  {isSuperAdmin ? 'Đặc quyền kiểm soát' : 'Bất biến • Chỉ Super Admin được sửa'}
                </span>
              )}

              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => onSuperAdminEdit(req)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 text-amber-300 text-[10px] font-bold flex items-center gap-1"
                >
                  <Edit3 className="w-3 h-3" /> Sửa bản ghi (Đặc quyền)
                </button>
              )}
            </div>

            {req.status === 'PENDING' && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                {isManager ? (
                  <>
                    <input
                      type="text"
                      value={rejectNotes[req.id] || ''}
                      onChange={(e) => setRejectNotes({ ...rejectNotes, [req.id]: e.target.value })}
                      placeholder="Ghi chú duyệt / Bắt buộc nhập lý do nếu từ chối..."
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onDecision(req.id, 'APPROVED', rejectNotes[req.id] || '')}
                        className="py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                      >
                        Phê duyệt
                      </button>
                      <button
                        type="button"
                        onClick={() => onDecision(req.id, 'REJECTED', rejectNotes[req.id] || '')}
                        className="py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold"
                      >
                        Từ chối
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onCancel(req.id)}
                    className="w-full py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                  >
                    Hủy đơn chờ duyệt (Append-only)
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// 7. TAB 5: BÁO CÁO & 4 BIỂU ĐỒ TRỰC QUAN (PURE SVG + TAILWIND)
// ============================================================================

function ReportsDashboardTab({
  user,
  records,
  requests,
  auditTrails,
  onEvaluate,
  onExportRecords,
  onExportAudit,
  onSuperAdminEdit,
  onViewDiff
}) {
  const [timeFilter, setTimeFilter] = useState('ALL'); // ALL | TODAY | 7DAYS
  const [evalTargetId, setEvalTargetId] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const isManager = user.role === 'MANAGER' || isSuperAdmin;

  // Lọc dữ liệu theo phạm vi thời gian
  const filteredRecords = useMemo(() => {
    const todayKey = dateKeyLocal(new Date());
    const sevenDaysAgoMs = Date.now() - 7 * 86400000;
    return records.filter((r) => {
      if (timeFilter === 'TODAY') return dateKeyLocal(r.createdAt) === todayKey;
      if (timeFilter === '7DAYS') return new Date(r.createdAt).getTime() >= sevenDaysAgoMs;
      return true;
    });
  }, [records, timeFilter]);

  const filteredRequests = useMemo(() => {
    const todayKey = dateKeyLocal(new Date());
    const sevenDaysAgoMs = Date.now() - 7 * 86400000;
    return requests.filter((r) => {
      if (timeFilter === 'TODAY') return dateKeyLocal(r.createdAt) === todayKey;
      if (timeFilter === '7DAYS') return new Date(r.createdAt).getTime() >= sevenDaysAgoMs;
      return true;
    });
  }, [requests, timeFilter]);

  // Tính toán các chỉ số KPI tổng quan
  const kpis = useMemo(() => {
    const total = filteredRecords.length;
    const verifiedGps = filteredRecords.filter((r) => r.gps?.verified).length;
    const geofenceRate = total > 0 ? Math.round((verifiedGps / total) * 100) : 100;

    const allEvals = filteredRecords.flatMap((r) => r.evaluations || []);
    const avgStar =
      allEvals.length > 0
        ? (allEvals.reduce((sum, e) => sum + e.rating, 0) / allEvals.length).toFixed(1)
        : '—';

    const approvedReqs = filteredRequests.filter((r) => r.status === 'APPROVED').length;
    const decidedReqs = filteredRequests.filter(
      (r) => r.status === 'APPROVED' || r.status === 'REJECTED'
    ).length;
    const leaveApprovalRate = decidedReqs > 0 ? Math.round((approvedReqs / decidedReqs) * 100) : 100;

    return {
      total,
      geofenceRate,
      avgStar,
      evalCount: allEvals.length,
      leaveApprovalRate,
      auditCount: auditTrails.length
    };
  }, [filteredRecords, filteredRequests, auditTrails]);

  return (
    <div className="space-y-4">
      {/* Bộ lọc thời gian */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 flex gap-1 shadow-sm">
        {[
          { k: 'ALL', l: 'Toàn bộ' },
          { k: 'TODAY', l: 'Hôm nay' },
          { k: '7DAYS', l: '7 ngày qua' }
        ].map((f) => (
          <button
            key={f.k}
            type="button"
            onClick={() => setTimeFilter(f.k)}
            className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition ${
              timeFilter === f.k
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {f.l}
          </button>
        ))}
      </div>

      {/* 4 Thẻ KPI tổng quan */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <div className="text-[10px] font-bold uppercase text-slate-500">Tổng bản ghi</div>
          <div className="text-2xl font-extrabold text-indigo-700 mt-0.5">{kpis.total}</div>
          <div className="text-[10px] text-slate-400">Đã đồng bộ & băm Hash</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <div className="text-[10px] font-bold uppercase text-slate-500">Đúng Geofence</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-0.5">{kpis.geofenceRate}%</div>
          <div className="text-[10px] text-slate-400">Trong bán kính 100m</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <div className="text-[10px] font-bold uppercase text-slate-500">Điểm đánh giá TB</div>
          <div className="text-2xl font-extrabold text-amber-500 mt-0.5 flex items-center gap-1">
            {kpis.avgStar} <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
          </div>
          <div className="text-[10px] text-slate-400">Từ {kpis.evalCount} lượt chấm điểm</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <div className="text-[10px] font-bold uppercase text-slate-500">Vết chỉnh sửa Audit</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">{kpis.auditCount}</div>
          <div className="text-[10px] text-slate-400">Khóa cứng OLD → NEW</div>
        </div>
      </div>

      {/* BIỂU ĐỒ 1: Cột nhóm 7 ngày */}
      <SevenDayActivityChart records={records} />

      {/* BIỂU ĐỒ 2: Tròn Donut chuyển đổi Cơ cấu Nghiệp vụ / Trạng thái Đơn từ */}
      <DonutBreakdownChart records={filteredRecords} requests={filteredRequests} />

      {/* BIỂU ĐỒ 3: Cột ngang Tồn kho & Mặt trưng bày theo SKU */}
      <SkuInventoryChart records={filteredRecords} />

      {/* BIỂU ĐỒ 4: Vòng tiến độ Tuân thủ & Phân bổ Sao đánh giá KPI */}
      <ComplianceAndRatingChart
        geofenceRate={kpis.geofenceRate}
        leaveApprovalRate={kpis.leaveApprovalRate}
        records={filteredRecords}
      />

      {/* Nút xuất báo cáo CSV */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onExportRecords}
          className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
        >
          <Download className="w-3.5 h-3.5" /> Báo cáo (CSV)
        </button>
        <button
          type="button"
          onClick={onExportAudit}
          className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
        >
          <History className="w-3.5 h-3.5" /> Audit Trails (CSV)
        </button>
      </div>

      {/* Danh sách chi tiết bản ghi & Đánh giá Quản lý */}
      <div className="space-y-2.5">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
          Chi tiết bản ghi hiện trường ({filteredRecords.length})
        </div>

        {filteredRecords.map((rec) => (
          <div key={rec.id} className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                  rec.type === 'INVENTORY'
                    ? 'bg-emerald-100 text-emerald-800'
                    : rec.type === 'COMPETITOR'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-indigo-100 text-indigo-800'
                }`}
              >
                {rec.type} • #{rec.id}
              </span>
              <span className="font-mono text-[10px] text-slate-400 flex items-center gap-1">
                <Lock className="w-3 h-3 text-emerald-600" /> {rec.integrityHash}
              </span>
            </div>

            <div className="text-[11px] text-slate-600">
              <strong>Snapshot:</strong> {rec.actorSnapshot.name} ({rec.actorSnapshot.id}) •{' '}
              {formatDateTime(rec.createdAt)}
            </div>

            {rec.type === 'INVENTORY' && (
              <div className="bg-slate-50 rounded-xl p-2.5 text-xs space-y-1">
                <div className="font-bold text-slate-900">{rec.payload.productName}</div>
                <div className="flex flex-wrap gap-3 text-[11px] text-slate-700">
                  <span>
                    Tồn kho:{' '}
                    <strong className={rec.payload.stockQty < 25 ? 'text-rose-600' : 'text-emerald-700'}>
                      {rec.payload.stockQty}
                    </strong>
                  </span>
                  <span>
                    Mặt trưng bày: <strong>{rec.payload.facingCount}</strong>
                  </span>
                  <span>
                    HSD: <strong>{rec.payload.expiryDate}</strong>
                  </span>
                </div>
                {rec.payload.note && <div className="text-[11px] text-slate-500">{rec.payload.note}</div>}
              </div>
            )}

            {rec.type === 'COMPETITOR' && (
              <div className="bg-rose-50/60 rounded-xl p-2.5 text-xs space-y-1">
                <div className="font-bold text-rose-900">
                  {rec.payload.brand} • {rec.payload.sellingPrice}
                </div>
                <div className="text-[11px] text-slate-700">
                  {rec.payload.promoType} — {rec.payload.details}
                </div>
              </div>
            )}

            {(rec.type === 'CHECKIN' || rec.type === 'CHECKOUT') && (
              <div className="space-y-1.5">
                <div className="text-xs text-slate-700">{rec.payload.note}</div>
                {rec.payload.photoUrl && (
                  <img src={rec.payload.photoUrl} alt="Ảnh chấm công" className="w-full rounded-xl border" />
                )}
              </div>
            )}

            {/* Thanh Cách 2: Vết OLD/NEW & Nút đặc quyền Super Admin */}
            <div className="flex items-center justify-between flex-wrap gap-1.5 pt-1">
              {rec.editCount > 0 ? (
                <button
                  type="button"
                  onClick={() => onViewDiff(rec.id)}
                  className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 text-[10px] font-bold flex items-center gap-1"
                >
                  <Eye className="w-3 h-3" /> Đã sửa ({rec.editCount} lần) • Xem vết OLD/NEW
                </button>
              ) : (
                <span className="text-[10px] text-slate-500 flex items-center gap-1">
                  <Lock className="w-3 h-3 text-slate-400" />
                  {isSuperAdmin ? 'Dữ liệu nguyên bản' : 'Bất biến • Chỉ Super Admin được sửa'}
                </span>
              )}

              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => onSuperAdminEdit(rec)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-indigo-700 text-amber-300 text-[10px] font-bold flex items-center gap-1"
                >
                  <Edit3 className="w-3 h-3" /> Sửa bản ghi (Đặc quyền)
                </button>
              )}
            </div>

            {/* Đánh giá Quản lý (Append-only) */}
            {rec.evaluations?.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-slate-100">
                {rec.evaluations.map((ev) => (
                  <div key={ev.id} className="bg-emerald-50 rounded-lg p-2 text-[11px]">
                    <div className="flex items-center justify-between font-bold text-emerald-900">
                      <span>{ev.evaluator}</span>
                      <span className="flex items-center gap-0.5 text-amber-500">
                        <Star className="w-3 h-3 fill-amber-400" /> {ev.rating}/5
                      </span>
                    </div>
                    <div className="text-emerald-800 mt-0.5">{ev.comment}</div>
                  </div>
                ))}
              </div>
            )}

            {isManager && (
              <div className="pt-1">
                {evalTargetId === rec.id ? (
                  <div className="space-y-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <button key={s} type="button" onClick={() => setRating(s)}>
                          <Star
                            className={`w-4 h-4 ${
                              s <= rating ? 'text-amber-400 fill-amber-400' : 'text-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Nhập nhận xét đánh giá..."
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onEvaluate(rec.id, rating, comment);
                          setComment('');
                          setEvalTargetId(null);
                        }}
                        className="flex-1 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold"
                      >
                        Lưu đánh giá
                      </button>
                      <button
                        type="button"
                        onClick={() => setEvalTargetId(null)}
                        className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEvalTargetId(rec.id)}
                    className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-1"
                  >
                    <Star className="w-3.5 h-3.5" /> Chấm điểm & Nhận xét
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// BIỂU ĐỒ 1: CỘT NHÓM 7 NGÀY (XU HƯỚNG HOẠT ĐỘNG HIỆN TRƯỜNG)
// ----------------------------------------------------------------------------

function SevenDayActivityChart({ records }) {
  const [selectedIdx, setSelectedIdx] = useState(6);

  const daysData = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = dateKeyLocal(d);
      arr.push({
        key,
        label: shortDateLabel(d),
        checkin: 0,
        inventory: 0,
        competitor: 0
      });
    }
    const map = Object.fromEntries(arr.map((a) => [a.key, a]));
    records.forEach((r) => {
      const bucket = map[dateKeyLocal(r.createdAt)];
      if (!bucket) return;
      if (r.type === 'CHECKIN' || r.type === 'CHECKOUT') bucket.checkin += 1;
      else if (r.type === 'INVENTORY') bucket.inventory += 1;
      else if (r.type === 'COMPETITOR') bucket.competitor += 1;
    });
    return arr;
  }, [records]);

  const maxVal = Math.max(
    1,
    ...daysData.flatMap((d) => [d.checkin, d.inventory, d.competitor])
  );
  const activeDay = daysData[selectedIdx] || daysData[6];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <TrendingUp className="w-4 h-4 text-indigo-600" />
          Xu hướng hoạt động 7 ngày
        </div>
        <span className="text-[10px] text-slate-400">Chạm cột để xem chi tiết</span>
      </div>

      {/* Tooltip tương tác của ngày đang chọn */}
      <div className="bg-slate-900 text-white rounded-xl px-3 py-2 flex items-center justify-between text-[11px]">
        <span className="font-bold text-indigo-300">Ngày {activeDay.label}</span>
        <div className="flex items-center gap-3 font-semibold">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-indigo-400" /> {activeDay.checkin} CC
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400" /> {activeDay.inventory} KK
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-400" /> {activeDay.competitor} ĐT
          </span>
        </div>
      </div>

      {/* SVG Grouped Bar Chart */}
      <svg viewBox="0 0 350 150" className="w-full h-auto overflow-visible">
        {/* Đường lưới ngang */}
        {[0, 0.5, 1].map((ratio, idx) => {
          const y = 120 - ratio * 95;
          return (
            <g key={idx}>
              <line x1="20" y1={y} x2="345" y2={y} stroke="#e2e8f0" strokeDasharray="3 3" strokeWidth="1" />
              <text x="14" y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                {Math.round(maxVal * ratio)}
              </text>
            </g>
          );
        })}

        {daysData.map((d, idx) => {
          const groupX = 28 + idx * 45;
          const isSelected = idx === selectedIdx;
          const h1 = (d.checkin / maxVal) * 95;
          const h2 = (d.inventory / maxVal) * 95;
          const h3 = (d.competitor / maxVal) * 95;

          return (
            <g
              key={d.key}
              className="cursor-pointer"
              onMouseEnter={() => setSelectedIdx(idx)}
              onClick={() => setSelectedIdx(idx)}
            >
              <rect
                x={groupX - 4}
                y="18"
                width="38"
                height="126"
                rx="8"
                fill={isSelected ? '#eef2ff' : 'transparent'}
              />
              {/* Chấm công */}
              <rect
                x={groupX}
                y={120 - h1}
                width="8"
                height={Math.max(2, h1)}
                rx="3"
                fill="#4f46e5"
              />
              {/* Kiểm kê */}
              <rect
                x={groupX + 10}
                y={120 - h2}
                width="8"
                height={Math.max(2, h2)}
                rx="3"
                fill="#10b981"
              />
              {/* Đối thủ */}
              <rect
                x={groupX + 20}
                y={120 - h3}
                width="8"
                height={Math.max(2, h3)}
                rx="3"
                fill="#e11d48"
              />
              <text
                x={groupX + 14}
                y="136"
                textAnchor="middle"
                fontSize="9.5"
                fontWeight={isSelected ? '700' : '500'}
                fill={isSelected ? '#3730a3' : '#64748b'}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Chú giải */}
      <div className="flex items-center justify-center gap-4 text-[10px] font-semibold text-slate-600">
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600" /> Chấm công
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Kiểm kê
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-rose-600" /> Đối thủ
        </span>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// BIỂU ĐỒ 2: TRÒN DONUT (CƠ CẤU BÁO CÁO & TRẠNG THÁI ĐƠN TỪ)
// ----------------------------------------------------------------------------

function DonutBreakdownChart({ records, requests }) {
  const [mode, setMode] = useState('reports'); // reports | requests
  const [hoveredKey, setHoveredKey] = useState(null);

  const segments = useMemo(() => {
    if (mode === 'reports') {
      const checkin = records.filter((r) => r.type === 'CHECKIN' || r.type === 'CHECKOUT').length;
      const inventory = records.filter((r) => r.type === 'INVENTORY').length;
      const competitor = records.filter((r) => r.type === 'COMPETITOR').length;
      const reqCount = requests.length;
      return [
        { key: 'checkin', label: 'Chấm công', value: checkin, color: '#4f46e5' },
        { key: 'inventory', label: 'Kiểm kê SKU', value: inventory, color: '#10b981' },
        { key: 'competitor', label: 'Đối thủ', value: competitor, color: '#e11d48' },
        { key: 'requests', label: 'Đơn từ', value: reqCount, color: '#f59e0b' }
      ];
    }
    return [
      {
        key: 'APPROVED',
        label: 'Đã duyệt',
        value: requests.filter((r) => r.status === 'APPROVED').length,
        color: '#10b981'
      },
      {
        key: 'PENDING',
        label: 'Chờ duyệt',
        value: requests.filter((r) => r.status === 'PENDING').length,
        color: '#f59e0b'
      },
      {
        key: 'REJECTED',
        label: 'Từ chối',
        value: requests.filter((r) => r.status === 'REJECTED').length,
        color: '#e11d48'
      },
      {
        key: 'CANCELLED',
        label: 'Đã hủy',
        value: requests.filter((r) => r.status === 'CANCELLED').length,
        color: '#94a3b8'
      }
    ];
  }, [mode, records, requests]);

  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const arcs = segments.map((s) => {
    const ratio = total > 0 ? s.value / total : 0;
    const dashLen = ratio * circumference;
    const offset = -cumulative * circumference;
    cumulative += ratio;
    return { ...s, ratio, dashLen, offset };
  });

  const activeSeg = arcs.find((a) => a.key === hoveredKey);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <PieChart className="w-4 h-4 text-indigo-600" />
          Cơ cấu dữ liệu
        </div>
        <div className="flex bg-slate-100 p-0.5 rounded-lg text-[10px] font-bold">
          <button
            type="button"
            onClick={() => {
              setMode('reports');
              setHoveredKey(null);
            }}
            className={`px-2 py-1 rounded-md ${
              mode === 'reports' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'
            }`}
          >
            Cơ cấu báo cáo
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('requests');
              setHoveredKey(null);
            }}
            className={`px-2 py-1 rounded-md ${
              mode === 'requests' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'
            }`}
          >
            Trạng thái đơn từ
          </button>
        </div>
      </div>

      <div className="flex items-center gap-4">
        {/* SVG Donut */}
        <div className="relative w-32 h-32 shrink-0">
          <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
            <circle cx="60" cy="60" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="16" />
            {arcs.map((a) =>
              a.value > 0 ? (
                <circle
                  key={a.key}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={hoveredKey === a.key ? '19' : '16'}
                  strokeDasharray={`${a.dashLen} ${circumference}`}
                  strokeDashoffset={a.offset}
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setHoveredKey(a.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => setHoveredKey(hoveredKey === a.key ? null : a.key)}
                />
              ) : null
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <div className="text-lg font-extrabold text-slate-900">
              {activeSeg ? activeSeg.value : total}
            </div>
            <div className="text-[9px] font-bold text-slate-500 px-2 truncate max-w-[82px]">
              {activeSeg
                ? `${Math.round(activeSeg.ratio * 100)}% • ${activeSeg.label}`
                : 'Tổng cộng'}
            </div>
          </div>
        </div>

        {/* Interactive Legend */}
        <div className="flex-1 space-y-1.5">
          {arcs.map((a) => {
            const pct = total > 0 ? Math.round(a.ratio * 100) : 0;
            const isHover = hoveredKey === a.key;
            return (
              <button
                key={a.key}
                type="button"
                onMouseEnter={() => setHoveredKey(a.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => setHoveredKey(isHover ? null : a.key)}
                className={`w-full flex items-center justify-between px-2 py-1 rounded-lg text-xs transition ${
                  isHover ? 'bg-slate-100 font-bold' : ''
                }`}
              >
                <span className="flex items-center gap-1.5 text-slate-700 truncate">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: a.color }} />
                  {a.label}
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-900">
                  {a.value} <span className="text-slate-400 font-normal">({pct}%)</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// BIỂU ĐỒ 3: CỘT NGANG TỒN KHO & MẶT TRƯNG BÀY THEO SKU
// ----------------------------------------------------------------------------

function SkuInventoryChart({ records }) {
  const [selectedSku, setSelectedSku] = useState(null);

  const skuList = useMemo(() => {
    const map = new Map();
    // Lấy bản ghi mới nhất cho mỗi SKU (records đã sắp xếp mới nhất trước)
    records.forEach((r) => {
      if (r.type !== 'INVENTORY') return;
      const sku = r.payload?.sku;
      if (!sku || map.has(sku)) return;
      map.set(sku, {
        sku,
        name: r.payload.productName,
        stockQty: Number(r.payload.stockQty) || 0,
        facingCount: Number(r.payload.facingCount) || 0,
        expiryDate: r.payload.expiryDate
      });
    });
    return Array.from(map.values()).sort((a, b) => a.stockQty - b.stockQty);
  }, [records]);

  const maxStock = Math.max(30, ...skuList.map((s) => s.stockQty));

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <BarChart3 className="w-4 h-4 text-emerald-600" />
          Tồn kho & Mặt trưng bày theo SKU
        </div>
        <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full">
          Cảnh báo &lt; 25
        </span>
      </div>

      {skuList.length === 0 ? (
        <div className="text-xs text-slate-400 text-center py-4">
          Chưa có dữ liệu kiểm kê trong khoảng thời gian này.
        </div>
      ) : (
        <div className="space-y-2.5">
          {skuList.map((item) => {
            const pct = Math.min(100, Math.round((item.stockQty / maxStock) * 100));
            const isLow = item.stockQty < 25;
            const isActive = selectedSku === item.sku;

            return (
              <button
                key={item.sku}
                type="button"
                onClick={() => setSelectedSku(isActive ? null : item.sku)}
                className={`w-full text-left p-2 rounded-xl border transition ${
                  isActive ? 'border-indigo-300 bg-indigo-50/40' : 'border-transparent hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-bold text-slate-800 truncate pr-2">{item.name}</span>
                  <span className={`font-mono font-extrabold shrink-0 ${isLow ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {item.stockQty} lốc
                  </span>
                </div>

                {/* Thanh tồn kho */}
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isLow ? 'bg-gradient-to-r from-amber-500 to-rose-500' : 'bg-gradient-to-r from-indigo-500 to-emerald-500'
                    }`}
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                  <span className="font-mono">{item.sku}</span>
                  <span className="font-semibold text-indigo-700">
                    Mặt trưng bày: {item.facingCount} mặt
                  </span>
                </div>

                {isActive && (
                  <div className="mt-1.5 pt-1.5 border-t border-indigo-100 text-[10px] text-slate-600 flex justify-between">
                    <span>HSD gần nhất: <strong>{item.expiryDate}</strong></span>
                    <span className={isLow ? 'text-rose-600 font-bold' : 'text-emerald-600 font-bold'}>
                      {isLow ? 'Cần châm hàng gấp' : 'Mức tồn an toàn'}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// BIỂU ĐỒ 4: VÒNG TIẾN ĐỘ TUÂN THỦ & PHÂN BỔ SAO ĐÁNH GIÁ KPI
// ----------------------------------------------------------------------------

function ComplianceAndRatingChart({ geofenceRate, leaveApprovalRate, records }) {
  const starStats = useMemo(() => {
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let total = 0;
    records.forEach((r) => {
      (r.evaluations || []).forEach((ev) => {
        const s = Math.min(5, Math.max(1, Math.round(ev.rating)));
        counts[s] += 1;
        total += 1;
      });
    });
    return { counts, total };
  }, [records]);

  const renderGauge = (label, percent, color) => {
    const r = 30;
    const c = 2 * Math.PI * r;
    const offset = c - (Math.min(100, Math.max(0, percent)) / 100) * c;
    return (
      <div className="flex flex-col items-center bg-slate-50 rounded-xl p-3 border border-slate-100">
        <div className="relative w-20 h-20">
          <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
            <circle cx="40" cy="40" r={r} fill="none" stroke="#e2e8f0" strokeWidth="8" />
            <circle
              cx="40"
              cy="40"
              r={r}
              fill="none"
              stroke={color}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={offset}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center text-sm font-extrabold text-slate-900">
            {percent}%
          </div>
        </div>
        <div className="text-[11px] font-bold text-slate-700 mt-1.5 text-center">{label}</div>
      </div>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3.5">
      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
        <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
        Tuân thủ Geofence & Phân bổ Sao KPI
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {renderGauge('Tuân thủ Geofence', geofenceRate, '#10b981')}
        {renderGauge('Tỷ lệ duyệt đơn', leaveApprovalRate, '#4f46e5')}
      </div>

      {/* Phân bổ 1-5 sao */}
      <div className="pt-2 border-t border-slate-100 space-y-1.5">
        <div className="text-[11px] font-bold text-slate-600 mb-1">
          Phân bổ đánh giá từ Quản lý ({starStats.total} lượt)
        </div>
        {[5, 4, 3, 2, 1].map((star) => {
          const count = starStats.counts[star];
          const pct = starStats.total > 0 ? Math.round((count / starStats.total) * 100) : 0;
          return (
            <div key={star} className="flex items-center gap-2 text-[11px]">
              <span className="w-9 font-bold text-slate-700 flex items-center gap-0.5 shrink-0">
                {star} <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              </span>
              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-400 rounded-full transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="w-12 text-right font-mono text-[10px] text-slate-500 shrink-0">
                {count} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 8. TAB 6: HỆ THỐNG (ĐỔI NHÂN SỰ | AUDIT TRAILS | KIẾN TRÚC & SQL CÁCH 2)
// ============================================================================

function SystemTab({ store, setStore, records, auditTrails, onExportAudit, showToast }) {
  const [subTab, setSubTab] = useState('audit'); // staff | audit | sql
  const [pgId, setPgId] = useState(store.currentPg.id);
  const [mgrId, setMgrId] = useState(store.currentManager.id);
  const [copied, setCopied] = useState(false);

  const handleApplyStaff = () => {
    const newPg = REPLACEMENT_PGS.find((p) => p.id === pgId) || store.currentPg;
    const newMgr = REPLACEMENT_MANAGERS.find((m) => m.id === mgrId) || store.currentManager;
    setStore({ ...store, currentPg: newPg, currentManager: newMgr });
    showToast('Đã đổi nhân sự phụ trách! Lịch sử cũ vẫn giữ nguyên Snapshot gốc.');
  };

  const handleCopySql = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(SQL_APPROACH_2);
      setCopied(true);
      showToast('Đã sao chép mã SQL Cách 2 (RLS + Trigger)!');
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Sub-tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 grid grid-cols-3 gap-1 shadow-sm">
        {[
          { k: 'staff', l: 'Đổi nhân sự', icon: Users },
          { k: 'audit', l: 'Audit Trails', icon: History },
          { k: 'sql', l: 'SQL Cách 2', icon: Database }
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.k;
          return (
            <button
              key={t.k}
              type="button"
              onClick={() => setSubTab(t.k)}
              className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition ${
                active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.l}
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: GIẢ LẬP ĐỔI NHÂN SỰ */}
      {subTab === 'staff' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Users className="w-4 h-4 text-indigo-600" />
            Giả lập luân chuyển nhân sự tại điểm bán
          </div>
          <p className="text-[11px] text-slate-500">
            Khi đổi PG/PC hoặc Quản lý mới cho <strong>{store.name}</strong>, toàn bộ{' '}
            <strong>{records.length} bản ghi lịch sử</strong> đã tạo vẫn đóng băng tên nhân sự cũ trong{' '}
            <code>actorSnapshot</code>.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">PG/PC mới</label>
              <select
                value={pgId}
                onChange={(e) => setPgId(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
              >
                {REPLACEMENT_PGS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Quản lý mới</label>
              <select
                value={mgrId}
                onChange={(e) => setMgrId(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
              >
                {REPLACEMENT_MANAGERS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleApplyStaff}
            className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
          >
            Áp dụng luân chuyển (Kiểm chứng Snapshot bất biến)
          </button>
        </div>
      )}

      {/* SUB-TAB 2: NHẬT KÝ AUDIT TRAILS KHÓA CỨNG */}
      {subTab === 'audit' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-emerald-600" />
              Nhật ký khóa cứng ({auditTrails.length} vết)
            </div>
            <button
              type="button"
              onClick={onExportAudit}
              className="px-2.5 py-1 rounded-lg bg-slate-900 text-amber-300 text-[11px] font-bold flex items-center gap-1"
            >
              <Download className="w-3 h-3" /> Xuất CSV
            </button>
          </div>

          {auditTrails.map((tr) => (
            <div key={tr.trailId} className="bg-white rounded-2xl border border-amber-200 p-3.5 shadow-sm space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="font-bold text-slate-900">
                  {tr.trailId} • #{tr.targetRecordId}
                </span>
                <span className="text-slate-500">{formatDateTime(tr.timestamp)}</span>
              </div>
              <div className="text-[11px] font-semibold text-indigo-800">{tr.recordSummary}</div>

              <div className="space-y-1.5">
                {tr.changedFields.map((d, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <div className="bg-rose-50 border border-rose-200 rounded-lg p-2">
                      <div className="text-[9px] font-bold text-rose-600 uppercase">OLD • {d.label}</div>
                      <div className="text-rose-900 line-through font-semibold">{d.oldVal}</div>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                      <div className="text-[9px] font-bold text-emerald-600 uppercase">NEW • {d.label}</div>
                      <div className="text-emerald-900 font-bold">{d.newVal}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-lg p-2 text-[11px] text-slate-800">
                <strong>Lý do:</strong> {tr.reason}
              </div>
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>Người sửa: {tr.editedBy}</span>
                <span>{tr.trailHash}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB-TAB 3: KIẾN TRÚC BẢO MẬT & SQL CÁCH 2 */}
      {subTab === 'sql' && (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-indigo-600" />
              Kiến trúc Lưu trữ & Bảo mật Đề xuất
            </div>
            <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
              <li>
                <strong>PostgreSQL / Supabase RLS:</strong> Khóa quyền <code>UPDATE/DELETE</code> với PG & Quản lý; chỉ mở <code>UPDATE</code> cho duy nhất <code>super_admin</code>.
              </li>
              <li>
                <strong>Trigger Audit Trails (SECURITY DEFINER):</strong> Tự động sao chép nguyên vẹn <code>OLD → NEW</code> vào bảng khóa cứng <code>audit_trails</code>.
              </li>
              <li>
                <strong>Object Storage (WORM Lock):</strong> Ảnh chấm công & đối thủ gắn Watermark GPS + lưu khóa chống xóa.
              </li>
            </ul>
          </div>

          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-2.5 shadow-md">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-300">PostgreSQL / Supabase SQL (Cách 2)</span>
              <button
                type="button"
                onClick={handleCopySql}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[10px] font-bold flex items-center gap-1"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Đã sao chép' : 'Copy SQL'}
              </button>
            </div>
            <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-[10px] font-mono text-emerald-300 overflow-x-auto max-h-64 leading-relaxed">
              {SQL_APPROACH_2}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 9. MODALS CÁCH 2 (SUPER ADMIN EDIT & DIFF VIEWER) + TOAST
// ============================================================================

function SuperAdminEditModal({ target, onClose, onSave }) {
  const isReq = target.table === 'requests';
  const item = target.item;
  const [form, setForm] = useState(
    isReq
      ? {
          applyDate: item.applyDate,
          originalShift: item.originalShift,
          status: item.status,
          reason: item.reason
        }
      : { ...item.payload }
  );
  const [reason, setReason] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = { ...form };
    if (!isReq && item.type === 'INVENTORY') {
      cleaned.stockQty = Math.max(0, Number(cleaned.stockQty) || 0);
      cleaned.facingCount = Math.max(0, Number(cleaned.facingCount) || 0);
      cleaned.status = cleaned.stockQty === 0 ? 'OOS' : cleaned.stockQty < 25 ? 'LOW_STOCK' : 'NORMAL';
    }
    onSave(target.table, item.id, cleaned, reason);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-end sm:items-center justify-center p-3">
      <form onSubmit={handleSubmit} className="bg-white w-full max-w-md rounded-2xl overflow-hidden shadow-2xl">
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-amber-400 uppercase flex items-center gap-1">
              <Shield className="w-3.5 h-3.5" /> Đặc quyền Super Admin • UPDATE
            </div>
            <div className="text-sm font-bold">Chỉnh sửa #{item.id}</div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
          {isReq ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={form.applyDate}
                  onChange={(e) => setForm({ ...form, applyDate: e.target.value })}
                  className="px-3 py-2 bg-slate-50 border rounded-xl text-xs"
                />
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="px-3 py-2 bg-slate-50 border rounded-xl text-xs font-bold"
                >
                  <option value="PENDING">PENDING</option>
                  <option value="APPROVED">APPROVED</option>
                  <option value="REJECTED">REJECTED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border rounded-xl text-xs"
              />
            </>
          ) : item.type === 'INVENTORY' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-600">Tồn kho thực tế</label>
                  <input
                    type="number"
                    value={form.stockQty}
                    onChange={(e) => setForm({ ...form, stockQty: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600">Số mặt trưng bày</label>
                  <input
                    type="number"
                    value={form.facingCount}
                    onChange={(e) => setForm({ ...form, facingCount: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm font-bold"
                  />
                </div>
              </div>
              <textarea
                rows={2}
                value={form.note || ''}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border rounded-xl text-xs"
              />
            </>
          ) : (
            <textarea
              rows={3}
              value={form.note || form.details || ''}
              onChange={(e) =>
                setForm(
                  item.type === 'COMPETITOR'
                    ? { ...form, details: e.target.value }
                    : { ...form, note: e.target.value }
                )
              }
              className="w-full px-3 py-2 bg-slate-50 border rounded-xl text-xs"
            />
          )}

          <div className="pt-2 border-t border-slate-200">
            <label className="block text-xs font-bold text-rose-700 mb-1">
              Lý do chỉnh sửa (Bắt buộc lưu vào Audit Trails) *
            </label>
            <textarea
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="VD: Đối chiếu biên bản kiểm kho thực tế..."
              className="w-full px-3 py-2 bg-rose-50 border border-rose-300 rounded-xl text-xs"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-slate-900 text-amber-300 text-xs font-bold"
          >
            Xác nhận UPDATE & Khóa vết Audit Trail
          </button>
        </div>
      </form>
    </div>
  );
}

function DiffModal({ recordId, auditTrails, onClose }) {
  const list = auditTrails.filter((t) => t.targetRecordId === recordId);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-end sm:items-center justify-center p-3">
      <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden shadow-2xl">
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-emerald-400 uppercase flex items-center gap-1">
              <Lock className="w-3 h-3" /> Khóa cứng Trigger DB
            </div>
            <div className="text-sm font-bold">Vết chỉnh sửa #{recordId}</div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
          {list.map((tr) => (
            <div key={tr.trailId} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
              <div className="flex justify-between text-[10px] font-mono text-slate-600">
                <strong className="text-slate-900">{tr.trailId}</strong>
                <span>{formatDateTime(tr.timestamp)}</span>
              </div>

              {tr.changedFields.map((d, i) => (
                <div key={i} className="grid grid-cols-2 gap-1.5 text-xs">
                  <div className="bg-rose-50 border border-rose-200 rounded-lg p-2">
                    <div className="text-[9px] font-bold text-rose-600 uppercase">OLD • {d.label}</div>
                    <div className="text-rose-900 line-through font-semibold">{d.oldVal}</div>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                    <div className="text-[9px] font-bold text-emerald-600 uppercase">NEW • {d.label}</div>
                    <div className="text-emerald-900 font-bold">{d.newVal}</div>
                  </div>
                </div>
              ))}

              <div className="bg-white rounded-lg border border-amber-200 p-2 text-xs text-slate-700">
                <strong>Lý do:</strong> {tr.reason}
              </div>
              <div className="text-[10px] font-mono text-slate-500 flex justify-between">
                <span>Người sửa: {tr.editedBy}</span>
                <span>{tr.trailHash}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ToastBanner({ toast }) {
  const color =
    toast.type === 'error'
      ? 'bg-rose-600 text-white'
      : toast.type === 'info'
      ? 'bg-slate-900 text-white'
      : 'bg-emerald-600 text-white';

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-sm">
      <div className={`px-3.5 py-2.5 rounded-xl shadow-lg text-xs font-bold flex items-center gap-2 ${color}`}>
        {toast.type === 'error' ? (
          <AlertTriangle className="w-4 h-4 shrink-0" />
        ) : (
          <CheckCircle className="w-4 h-4 shrink-0" />
        )}
        <span>{toast.msg}</span>
      </div>
    </div>
  );
}