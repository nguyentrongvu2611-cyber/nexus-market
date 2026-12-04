import { useEffect, useMemo, useState } from 'react';

const CACHE_KEY = 'vn_provinces_2level_v3';

const FALLBACK_PROVINCES_2LEVEL = [
  {
    code: 79,
    name: 'Thành phố Hồ Chí Minh',
    wards: [
      { code: 26740, name: 'Phường Bến Nghé' },
      { code: 26743, name: 'Phường Bến Thành' },
      { code: 26836, name: 'Phường Linh Trung' },
      { code: 26842, name: 'Phường Hiệp Bình Chánh' },
      { code: 27088, name: 'Phường Thảo Điền' },
      { code: 27259, name: 'Phường Xóm Chiếu' },
    ],
  },
  {
    code: 1,
    name: 'Thành phố Hà Nội',
    wards: [
      { code: 1, name: 'Phường Phúc Xá' },
      { code: 4, name: 'Phường Trúc Bạch' },
      { code: 166, name: 'Phường Dịch Vọng' },
      { code: 175, name: 'Phường Yên Hòa' },
    ],
  },
  {
    code: 48,
    name: 'Thành phố Đà Nẵng',
    wards: [
      { code: 20233, name: 'Phường Thanh Bình' },
      { code: 20236, name: 'Phường Thuận Phước' },
      { code: 20239, name: 'Phường Thạch Thang' },
    ],
  },
];

let memoryTree = null;

function normalizeToTwoLevels(rawList) {
  return rawList.map((prov) => {
    let rawWards = [];

    if (Array.isArray(prov.wards) && prov.wards.length > 0) {
      // Dữ liệu API v2 chuẩn 2 cấp mới
      rawWards = prov.wards.map((w) => ({
        code: w.code,
        name: w.name,
        parentName: '',
      }));
    } else if (Array.isArray(prov.districts)) {
      // Dữ liệu 3 cấp cũ: giữ parentName để phân biệt các phường trùng tên
      rawWards = prov.districts.flatMap((d) =>
        (d.wards || []).map((w) => ({
          code: w.code,
          name: w.name,
          parentName: d.name,
        }))
      );
    }

    // Đếm số lần xuất hiện của mỗi tên Phường/Xã trong cùng Tỉnh/TP
    const nameCounts = {};
    for (const w of rawWards) {
      nameCounts[w.name] = (nameCounts[w.name] || 0) + 1;
    }

    const uniqueMap = new Map();
    for (const w of rawWards) {
      if (!uniqueMap.has(w.code)) {
        const displayName =
          nameCounts[w.name] > 1 && w.parentName
            ? `${w.name} (${w.parentName})`
            : w.name;
        uniqueMap.set(w.code, { code: w.code, name: displayName });
      }
    }

    const sortedWards = Array.from(uniqueMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'vi')
    );

    return {
      code: prov.code,
      name: prov.name,
      wards: sortedWards,
    };
  });
}

async function fetchVnTwoLevelLocations() {
  if (memoryTree) return memoryTree;
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryTree = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }

  // Ưu tiên API v2 (hành chính 2 cấp mới), nếu lỗi thì fallback sang v1
  const endpoints = [
    'https://provinces.open-api.vn/api/v2/?depth=2',
    'https://provinces.open-api.vn/api/?depth=3',
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const normalized = normalizeToTwoLevels(data);
        memoryTree = normalized;
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(normalized));
        } catch {
          // ignore quota errors
        }
        return normalized;
      }
    } catch {
      // try next endpoint
    }
  }

  memoryTree = FALLBACK_PROVINCES_2LEVEL;
  return FALLBACK_PROVINCES_2LEVEL;
}

export function buildFullAddress({
  street_address,
  ward_name,
  province_name,
}) {
  return [street_address, ward_name, province_name]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(', ');
}

export default function VietnamAddressPicker({
  value = {},
  onChange,
  required = true,
  disabled = false,
}) {
  const [provinces, setProvinces] = useState([]);
  const [loadingTree, setLoadingTree] = useState(true);
  const [wardFilter, setWardFilter] = useState('');

  useEffect(() => {
    let mounted = true;
    fetchVnTwoLevelLocations().then((tree) => {
      if (mounted) {
        setProvinces(tree);
        setLoadingTree(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const selectedProvince = provinces.find(
    (p) =>
      String(p.code) === String(value.province_code) ||
      p.name === value.province_name
  );

  const allWards = selectedProvince?.wards || [];

  const filteredWards = useMemo(() => {
    const q = wardFilter.trim().toLowerCase();
    if (!q) return allWards;
    return allWards.filter((w) => w.name.toLowerCase().includes(q));
  }, [allWards, wardFilter]);

  const selectedWard = allWards.find(
    (w) =>
      String(w.code) === String(value.ward_code) || w.name === value.ward_name
  );

  const emitChange = (patch) => {
    const next = { ...value, ...patch };
    delete next.district_code;
    delete next.district_name;
    next.full_address = buildFullAddress(next);
    onChange?.(next);
  };

  const handleProvinceChange = (code) => {
    const prov = provinces.find((p) => String(p.code) === String(code));
    setWardFilter('');
    emitChange({
      province_code: prov ? prov.code : '',
      province_name: prov ? prov.name : '',
      ward_code: '',
      ward_name: '',
    });
  };

  const handleWardChange = (code) => {
    const ward = allWards.find((w) => String(w.code) === String(code));
    emitChange({
      ward_code: ward ? ward.code : '',
      ward_name: ward ? ward.name : '',
    });
  };

  return (
    <div className="space-y-3">
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className="label">Tỉnh / Thành phố *</label>
          <select
            className="input bg-white"
            required={required}
            disabled={disabled || loadingTree}
            value={selectedProvince?.code || ''}
            onChange={(e) => handleProvinceChange(e.target.value)}
          >
            <option value="">
              {loadingTree
                ? 'Đang tải danh sách Tỉnh/TP...'
                : '-- Chọn Tỉnh / Thành phố --'}
            </option>
            {provinces.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label flex items-center justify-between">
            <span>Phường / Xã / Đặc khu *</span>
            {selectedProvince && (
              <span className="text-[11px] font-normal text-slate-400">
                {allWards.length} đơn vị
              </span>
            )}
          </label>
          <select
            className="input bg-white"
            required={required}
            disabled={disabled || !selectedProvince}
            value={selectedWard?.code || ''}
            onChange={(e) => handleWardChange(e.target.value)}
          >
            <option value="">-- Chọn Phường / Xã --</option>
            {filteredWards.map((w) => (
              <option key={w.code} value={w.code}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectedProvince && allWards.length > 25 && !disabled && (
        <div>
          <input
            type="text"
            className="input bg-white text-xs py-1.5"
            placeholder={`Lọc nhanh tên Phường/Xã thuộc ${selectedProvince.name}...`}
            value={wardFilter}
            onChange={(e) => setWardFilter(e.target.value)}
          />
        </div>
      )}

      <div>
        <label className="label">
          Địa chỉ cụ thể (Số nhà, tên đường, tổ/ấp/khu phố) *
        </label>
        <input
          type="text"
          className="input bg-white"
          required={required}
          disabled={disabled}
          placeholder="VD: Số 300A Đường Nguyễn Tất Thành"
          value={value.street_address || ''}
          onChange={(e) => emitChange({ street_address: e.target.value })}
        />
      </div>

      {buildFullAddress(value) && (
        <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2">
          Địa chỉ đầy đủ chuẩn hóa (2 cấp):{' '}
          <b className="text-slate-900">{buildFullAddress(value)}</b>
        </div>
      )}
    </div>
  );
}