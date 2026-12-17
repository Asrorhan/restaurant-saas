import React, { useState, useEffect } from 'react';
import { supabase } from '../supabase';
import { NANIM_CONFIG, formatUZS } from './config';

export default function NanimMenu() {
    const [categories, setCategories] = useState([]);
    const [menuItems, setMenuItems] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [cart, setCart] = useState([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    const [selectedItem, setSelectedItem] = useState(null);
    const [callingWaiter, setCallingWaiter] = useState(false);
    const [waiterCooldown, setWaiterCooldown] = useState(0);
    const [toast, setToast] = useState(null);

    const queryParams = new URLSearchParams(window.location.search);
    const branchId = Number(queryParams.get('branch')) || NANIM_CONFIG.branches[0].id;
    const tableNumber = Number(queryParams.get('table')) || 1;
    const currentBranch =
        NANIM_CONFIG.branches.find((b) => b.id === branchId) || NANIM_CONFIG.branches[0];

    const getPrepMinutes = (item) =>
        Number(item?.prep_time ?? item?.prep_time_minutes) || 5;

    const showToast = (message, type = 'success') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 3500);
    };

    const fetchMenuData = async (isFirstTime = false) => {
        if (isFirstTime) setLoading(true);

        const { data: catData } = await supabase
            .from('categories')
            .select('*')
            .eq('tenant_id', NANIM_CONFIG.tenantId)
            .order('id', { ascending: true });

        if (catData) setCategories(catData);

        const { data: itemData } = await supabase
            .from('menu_items')
            .select('*')
            .eq('tenant_id', NANIM_CONFIG.tenantId)
            .or(`branch_id.is.null,branch_id.eq.${branchId}`)
            .order('id', { ascending: false });

        if (itemData) setMenuItems(itemData);

        setLoading(false);
    };

    useEffect(() => {
        fetchMenuData(true);

        const channel = supabase
            .channel(`nanim-menu-${branchId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'menu_items',
                    filter: `tenant_id=eq.${NANIM_CONFIG.tenantId}`,
                },
                () => fetchMenuData(false)
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [branchId]);

    useEffect(() => {
        if (waiterCooldown <= 0) return;
        const timer = setInterval(() => {
            setWaiterCooldown((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [waiterCooldown]);

    const addToCart = (item) => {
        if (!item.is_available) return;
        setCart((prev) => {
            const existing = prev.find((i) => i.id === item.id);
            if (existing) {
                return prev.map((i) =>
                    i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i
                );
            }
            return [...prev, { ...item, quantity: 1 }];
        });
    };

    const removeFromCart = (itemId) => {
        setCart((prev) =>
            prev
                .map((i) => (i.id === itemId ? { ...i, quantity: i.quantity - 1 } : i))
                .filter((i) => i.quantity > 0)
        );
    };

    const handleCallWaiter = async () => {
        if (callingWaiter || waiterCooldown > 0) return;
        setCallingWaiter(true);

        const { error } = await supabase.from('waiter_calls').insert([
            {
                tenant_id: NANIM_CONFIG.tenantId,
                branch_id: branchId,
                table_number: tableNumber,
                status: 'calling',
            },
        ]);

        setCallingWaiter(false);

        if (error) {
            showToast(`Xatolik: ${error.message}`, 'error');
        } else {
            setWaiterCooldown(45);
            showToast('Ofitsiant chaqirildi, hozir yoningizga keladi!');
        }
    };

    const submitOrder = async () => {
        if (cart.length === 0) return showToast('Savat bo‘sh!', 'error');

        const addedTotal = cart.reduce(
            (sum, item) => sum + Number(item.price) * item.quantity,
            0
        );
        const maxPrepMinutes = Math.max(...cart.map((item) => getPrepMinutes(item)));
        const estimatedReadyAt = new Date(
            Date.now() + maxPrepMinutes * 60 * 1000
        ).toISOString();

        setSubmitting(true);

        const { data: existingOrders } = await supabase
            .from('orders')
            .select('id, total_price')
            .eq('tenant_id', NANIM_CONFIG.tenantId)
            .eq('branch_id', branchId)
            .eq('table_number', tableNumber)
            .not('status', 'in', '("completed","cancelled")')
            .order('id', { ascending: false })
            .limit(1);

        let targetOrderId = null;
        let nextBatchNumber = 1;

        if (existingOrders && existingOrders.length > 0) {
            const existingOrder = existingOrders[0];
            targetOrderId = existingOrder.id;

            const { data: prevItems } = await supabase
                .from('order_items')
                .select('batch_number')
                .eq('order_id', targetOrderId);

            const maxBatch =
                prevItems?.reduce(
                    (max, it) => Math.max(max, Number(it.batch_number) || 1),
                    0
                ) || 1;
            nextBatchNumber = maxBatch + 1;

            const newTotalPrice = Number(existingOrder.total_price || 0) + addedTotal;

            const { error: updateError } = await supabase
                .from('orders')
                .update({
                    total_price: newTotalPrice,
                    estimated_ready_at: estimatedReadyAt,
                })
                .eq('id', targetOrderId);

            if (updateError) {
                setSubmitting(false);
                return showToast(`Xatolik: ${updateError.message}`, 'error');
            }
        } else {
            const { data: newOrder, error: orderError } = await supabase
                .from('orders')
                .insert([
                    {
                        tenant_id: NANIM_CONFIG.tenantId,
                        branch_id: branchId,
                        order_type: 'dine_in',
                        table_number: tableNumber,
                        status: 'new',
                        total_price: addedTotal,
                        payment_method: 'counter',
                        payment_status: 'pending',
                        estimated_ready_at: estimatedReadyAt,
                    },
                ])
                .select()
                .single();

            if (orderError) {
                setSubmitting(false);
                return showToast(`Xatolik: ${orderError.message}`, 'error');
            }

            targetOrderId = newOrder.id;
        }

        const orderItemsData = cart.map((item) => ({
            order_id: targetOrderId,
            menu_item_id: item.id,
            item_name: item.name,
            unit_price: item.price,
            price_at_time: item.price,
            quantity: item.quantity,
            batch_number: nextBatchNumber,
            item_status: 'new',
        }));

        const { error: itemsError } = await supabase
            .from('order_items')
            .insert(orderItemsData);

        setSubmitting(false);

        if (itemsError) {
            showToast(`Xatolik: ${itemsError.message}`, 'error');
        } else {
            setCart([]);
            showToast(
                `Buyurtma qabul qilindi! Taxminan ${maxPrepMinutes} daqiqada tayyor bo‘ladi.`
            );
        }
    };

    const categoryOrder = categories.reduce((acc, cat, index) => {
        acc[cat.id] = index;
        return acc;
    }, {});

    const sortedMenuItems = [...menuItems].sort(
        (a, b) => (categoryOrder[a.category_id] ?? 0) - (categoryOrder[b.category_id] ?? 0)
    );

    const filteredItems =
        selectedCategory === 'all'
            ? sortedMenuItems
            : sortedMenuItems.filter((item) => item.category_id === selectedCategory);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 font-bold">
                Menyu yuklanmoqda...
            </div>
        );
    }

    return (
        <div className="max-w-md mx-auto bg-slate-50 min-h-screen p-4 font-sans pb-32">
            {toast && (
                <div
                    className={`fixed top-4 left-4 right-4 max-w-md mx-auto z-50 px-4 py-3 rounded-2xl shadow-lg text-xs font-bold text-white transition ${toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
                        }`}
                >
                    {toast.message}
                </div>
            )}

            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
                <div>
                    <h1 className="text-xl font-black text-slate-900">{NANIM_CONFIG.name}</h1>
                    <div className="flex items-center gap-2 mt-1">
                        <span className="text-[11px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-md font-bold">
                            {currentBranch.name}
                        </span>
                        <span className="text-[11px] bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full font-extrabold">
                            {tableNumber}-stol
                        </span>
                    </div>
                </div>

                <button
                    onClick={handleCallWaiter}
                    disabled={callingWaiter || waiterCooldown > 0}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition shadow-sm ${waiterCooldown > 0
                            ? 'bg-amber-100 text-amber-800 border border-amber-300'
                            : 'bg-amber-500 hover:bg-amber-600 text-white active:scale-95'
                        }`}
                >
                    {waiterCooldown > 0 ? `Chaqirildi (${waiterCooldown}s)` : '🔔 Ofitsiantni chaqirish'}
                </button>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-3 mb-4 no-scrollbar">
                <button
                    onClick={() => setSelectedCategory('all')}
                    className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${selectedCategory === 'all'
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-600 border border-slate-200'
                        }`}
                >
                    Barchasi
                </button>
                {categories.map((cat) => (
                    <button
                        key={cat.id}
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${selectedCategory === cat.id
                                ? 'bg-slate-900 text-white'
                                : 'bg-white text-slate-600 border border-slate-200'
                            }`}
                    >
                        {cat.name}
                    </button>
                ))}
            </div>

            {filteredItems.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm font-medium">
                    Hozircha bu bo‘limda taomlar yo‘q.
                </div>
            ) : (
                <div className="space-y-3">
                    {filteredItems.map((item) => {
                        const cartItem = cart.find((i) => i.id === item.id);
                        const isAvailable = item.is_available;
                        const prepMin = getPrepMinutes(item);

                        return (
                            <div
                                key={item.id}
                                className={`p-3.5 rounded-2xl border transition flex justify-between items-center gap-3 ${isAvailable
                                        ? 'bg-white border-slate-200'
                                        : 'bg-slate-100 border-slate-200 opacity-60'
                                    }`}
                            >
                                <div
                                    onClick={() => setSelectedItem(item)}
                                    className="flex items-center gap-3 flex-1 cursor-pointer"
                                >
                                    {item.image_url ? (
                                        <img
                                            src={item.image_url}
                                            alt={item.name}
                                            className="w-16 h-16 object-cover rounded-xl border border-slate-100 flex-shrink-0"
                                        />
                                    ) : (
                                        <div className="w-16 h-16 bg-slate-100 rounded-xl flex items-center justify-center text-2xl flex-shrink-0">
                                            🍔
                                        </div>
                                    )}

                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <h3 className="font-bold text-slate-900 text-sm">{item.name}</h3>
                                            {!isAvailable && (
                                                <span className="text-[10px] bg-rose-100 text-rose-700 font-black px-2 py-0.5 rounded-md">
                                                    Tugagan
                                                </span>
                                            )}
                                        </div>
                                        {item.description && (
                                            <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                                                {item.description}
                                            </p>
                                        )}
                                        <div className="flex items-center gap-2 mt-1.5">
                                            <span className="text-sm font-extrabold text-slate-900">
                                                {formatUZS(item.price)}
                                            </span>
                                            <span className="text-[10px] text-slate-400 font-semibold">
                                                • ~{prepMin} daq
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex-shrink-0">
                                    {!isAvailable ? (
                                        <button
                                            disabled
                                            className="bg-slate-200 text-slate-400 text-xs font-bold px-3 py-2 rounded-xl cursor-not-allowed"
                                        >
                                            Mavjud emas
                                        </button>
                                    ) : cartItem ? (
                                        <div className="flex items-center gap-2 bg-slate-900 text-white rounded-xl p-1">
                                            <button
                                                onClick={() => removeFromCart(item.id)}
                                                className="w-7 h-7 flex items-center justify-center font-bold"
                                            >
                                                -
                                            </button>
                                            <span className="text-xs font-bold min-w-[16px] text-center">
                                                {cartItem.quantity}
                                            </span>
                                            <button
                                                onClick={() => addToCart(item)}
                                                className="w-7 h-7 flex items-center justify-center font-bold"
                                            >
                                                +
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            onClick={() => addToCart(item)}
                                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition"
                                        >
                                            + Qo‘shish
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {selectedItem && (
                <div
                    onClick={() => setSelectedItem(null)}
                    className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-4"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl animate-fade-in"
                    >
                        <div className="relative">
                            {selectedItem.image_url ? (
                                <img
                                    src={selectedItem.image_url}
                                    alt={selectedItem.name}
                                    className="w-full h-64 object-cover"
                                />
                            ) : (
                                <div className="w-full h-56 bg-slate-100 flex items-center justify-center text-6xl">
                                    🍔
                                </div>
                            )}
                            <button
                                onClick={() => setSelectedItem(null)}
                                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/60 text-white font-bold flex items-center justify-center"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="p-5">
                            <div className="flex justify-between items-start gap-3">
                                <h2 className="text-xl font-black text-slate-900">{selectedItem.name}</h2>
                                <span className="text-xs bg-slate-100 text-slate-700 font-bold px-2.5 py-1 rounded-lg whitespace-nowrap">
                                    ⏱ ~{getPrepMinutes(selectedItem)} daqiqa
                                </span>
                            </div>

                            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                                {selectedItem.description || 'Mazali va yangi tayyorlangan taom.'}
                            </p>

                            <div className="flex items-center justify-between mt-6 pt-4 border-t border-slate-100">
                                <span className="text-xl font-black text-slate-900">
                                    {formatUZS(selectedItem.price)}
                                </span>

                                {selectedItem.is_available ? (
                                    (() => {
                                        const inCart = cart.find((i) => i.id === selectedItem.id);
                                        return inCart ? (
                                            <div className="flex items-center gap-3 bg-slate-900 text-white rounded-xl px-2 py-1.5">
                                                <button
                                                    onClick={() => removeFromCart(selectedItem.id)}
                                                    className="w-8 h-8 flex items-center justify-center font-bold text-lg"
                                                >
                                                    -
                                                </button>
                                                <span className="text-sm font-black">{inCart.quantity}</span>
                                                <button
                                                    onClick={() => addToCart(selectedItem)}
                                                    className="w-8 h-8 flex items-center justify-center font-bold text-lg"
                                                >
                                                    +
                                                </button>
                                            </div>
                                        ) : (
                                            <button
                                                onClick={() => addToCart(selectedItem)}
                                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-3 rounded-xl text-sm transition"
                                            >
                                                Savatga qo‘shish
                                            </button>
                                        );
                                    })()
                                ) : (
                                    <span className="text-xs font-bold text-rose-600 bg-rose-50 px-3 py-2 rounded-xl">
                                        Hozircha tugagan
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {cart.length > 0 && (
                <div className="fixed bottom-4 left-4 right-4 max-w-md mx-auto bg-slate-900 text-white p-4 rounded-2xl shadow-2xl flex justify-between items-center z-40">
                    <div>
                        <span className="text-xs text-slate-400 block">
                            {cart.reduce((a, b) => a + b.quantity, 0)} ta taom tanlandi
                        </span>
                        <span className="text-lg font-black">
                            {formatUZS(
                                cart.reduce((a, b) => a + Number(b.price) * b.quantity, 0)
                            )}
                        </span>
                    </div>
                    <button
                        onClick={submitOrder}
                        disabled={submitting}
                        className="bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-600 text-white font-bold px-5 py-3 rounded-xl text-sm transition"
                    >
                        {submitting ? 'Yuborilmoqda...' : 'Buyurtma berish'}
                    </button>
                </div>
            )}
        </div>
    );
}