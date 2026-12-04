import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const CartContext = createContext(null);
const STORAGE_KEY = 'nexus_cart_v2';

function loadInitial() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function getItemKey(item) {
  return `${item.product_id}-${item.variant_id || 'def'}`;
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(loadInitial);
  const [selectedKeys, setSelectedKeys] = useState([]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  // Giữ danh sách tích chọn luôn khớp với các món đang có trong giỏ
  useEffect(() => {
    const validKeys = new Set(items.map(getItemKey));
    setSelectedKeys((prev) => prev.filter((k) => validKeys.has(k)));
  }, [items]);

  // Mỗi item trong giỏ phân biệt duy nhất bằng (product_id + variant_id)
  const add = (product, quantity = 1, variant = null) => {
    const selectedVar = variant || product.variants?.[0] || null;
    const variantId = selectedVar?.id ?? null;
    const unitPrice =
      selectedVar?.sale_price && selectedVar.sale_price > 0
        ? selectedVar.sale_price
        : selectedVar?.price_amount ?? product.price_amount;
    const variantLabel = selectedVar?.option_values
      ? Object.values(selectedVar.option_values).join(' / ')
      : null;
    const weightG = selectedVar?.weight_g || product.weight_g || 500;

    setItems((prev) => {
      const idx = prev.findIndex(
        (it) =>
          String(it.product_id) === String(product.id) &&
          String(it.variant_id ?? '') === String(variantId ?? '')
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + quantity };
        return next;
      }
      return [
        ...prev,
        {
          product_id: Number(product.id),
          variant_id: variantId,
          variant_label: variantLabel,
          sku: selectedVar?.sku || product.sku,
          name: product.name,
          price: unitPrice,
          weight_g: weightG,
          image: selectedVar?.image_url || product.image_urls?.[0] || null,
          shop: product.shop,
          quantity,
        },
      ];
    });

    // Tự động tích chọn món vừa thêm vào giỏ
    const newKey = `${Number(product.id)}-${variantId || 'def'}`;
    setSelectedKeys((prev) =>
      prev.includes(newKey) ? prev : [...prev, newKey]
    );
  };

  const updateQty = (productId, quantity, variantId = null) => {
    if (quantity <= 0) return remove(productId, variantId);
    setItems((prev) =>
      prev.map((it) =>
        String(it.product_id) === String(productId) &&
        String(it.variant_id ?? '') === String(variantId ?? '')
          ? { ...it, quantity }
          : it
      )
    );
  };

  const remove = (productId, variantId = null) =>
    setItems((prev) =>
      prev.filter(
        (it) =>
          !(
            String(it.product_id) === String(productId) &&
            String(it.variant_id ?? '') === String(variantId ?? '')
          )
      )
    );

  const clear = () => {
    setItems([]);
    setSelectedKeys([]);
  };

  // Xóa riêng các món đã thanh toán (giữ lại các món chưa tích chọn trong giỏ)
  const removeSelected = () => {
    const selectedSet = new Set(selectedKeys);
    setItems((prev) => prev.filter((it) => !selectedSet.has(getItemKey(it))));
    setSelectedKeys([]);
  };

  // Tích chọn / bỏ chọn 1 món
  const toggleSelectItem = (key) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  // Tích chọn / bỏ chọn toàn bộ món của 1 Shop
  const toggleSelectShop = (shopItems) => {
    const keys = shopItems.map(getItemKey);
    const allSelected = keys.every((k) => selectedKeys.includes(k));
    setSelectedKeys((prev) =>
      allSelected
        ? prev.filter((k) => !keys.includes(k))
        : Array.from(new Set([...prev, ...keys]))
    );
  };

  // Tích chọn / bỏ chọn tất cả giỏ hàng
  const toggleSelectAll = () => {
    if (selectedKeys.length === items.length) {
      setSelectedKeys([]);
    } else {
      setSelectedKeys(items.map(getItemKey));
    }
  };

  // Đổi phân loại ngay tại Giỏ hàng (tự động gộp số lượng nếu phân loại mới đã tồn tại)
  const changeVariant = (oldItem, newVariant) => {
    const oldKey = getItemKey(oldItem);
    const newVariantId = newVariant.id;
    const label = newVariant.option_values
      ? Object.values(newVariant.option_values).join(' / ')
      : newVariant.sku;
    const effectivePrice =
      newVariant.sale_price && newVariant.sale_price > 0
        ? newVariant.sale_price
        : newVariant.price_amount;

    setItems((prev) => {
      const existIdx = prev.findIndex(
        (i) =>
          String(i.product_id) === String(oldItem.product_id) &&
          String(i.variant_id ?? '') === String(newVariantId ?? '')
      );
      if (existIdx !== -1 && String(newVariantId) !== String(oldItem.variant_id)) {
        return prev
          .map((it, idx) =>
            idx === existIdx
              ? { ...it, quantity: it.quantity + oldItem.quantity }
              : it
          )
          .filter((it) => getItemKey(it) !== oldKey);
      }
      return prev.map((it) =>
        getItemKey(it) === oldKey
          ? {
              ...it,
              variant_id: newVariantId,
              variant_label: label,
              sku: newVariant.sku || it.sku,
              price: effectivePrice,
              weight_g: newVariant.weight_g || it.weight_g || 500,
              image: newVariant.image_url || it.image,
            }
          : it
      );
    });

    const newKey = `${oldItem.product_id}-${newVariantId || 'def'}`;
    setSelectedKeys((prev) =>
      prev.includes(oldKey)
        ? Array.from(new Set([...prev.filter((k) => k !== oldKey), newKey]))
        : prev
    );
  };

  const selectedItems = useMemo(
    () => items.filter((it) => selectedKeys.includes(getItemKey(it))),
    [items, selectedKeys]
  );

  const total = useMemo(
    () => items.reduce((sum, it) => sum + it.price * it.quantity, 0),
    [items]
  );

  const count = useMemo(
    () => items.reduce((sum, it) => sum + it.quantity, 0),
    [items]
  );

  const groups = useMemo(() => {
    const map = new Map();
    for (const it of items) {
      const key = it.shop?.id ?? 0;
      if (!map.has(key)) {
        map.set(key, { shop: it.shop, items: [], subtotal: 0 });
      }
      const g = map.get(key);
      g.items.push(it);
      g.subtotal += it.price * it.quantity;
    }
    return Array.from(map.values());
  }, [items]);

  const value = useMemo(
    () => ({
      items,
      groups,
      total,
      count,
      selectedKeys,
      selectedItems,
      add,
      updateQty,
      remove,
      clear,
      removeSelected,
      toggleSelectItem,
      toggleSelectShop,
      toggleSelectAll,
      changeVariant,
    }),
    [items, groups, total, count, selectedKeys, selectedItems]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}