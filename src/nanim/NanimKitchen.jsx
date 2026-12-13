import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabase';
import { NANIM_CONFIG, formatUZS } from './config';

const STATUS_LABELS = {
    new: 'Yangi',
    preparing: 'Tayyorlanmoqda',
    ready: 'Tayyor',
    served: 'Topshirildi',
};

const NEXT_STATUS = {
    new: 'preparing',
    preparing: 'ready',
    ready: 'served',
    served: 'served',
};

export default function NanimKitchen() {
    const queryParams = new URLSearchParams(window.location.search);
    const initialBranch = Number(queryParams.get('branch')) || NANIM_CONFIG.branches[0].id;

    const [branchId, setBranchId] = useState(initialBranch);
    const [orders, setOrders] = useState([]);
    const [orderItems, setOrderItems] = useState([]);
    const [waiterCalls, setWaiterCalls] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeOrderId, setActiveOrderId] = useState(null);

    const fetchKitchenData = useCallback(async (isFirst = false) => {
        if (isFirst) setLoading(true);

        const { data: ordersData } = await supabase
            .from('orders')
            .select('*')
            .eq('tenant_id', NANIM_CONFIG.tenantId)
            .eq('branch_id', branchId)
            .not('status', 'in', '("completed","cancelled")')
            .order('created_at', { ascending: false });

        const activeOrders = ordersData || [];
        setOrders(activeOrders);

        if (activeOrders.length > 0) {
            const orderIds = activeOrders.map((o) => o.id);
            const { data: itemsData } = await supabase
                .from('order_items')
                .select('*')
                .in('order_id', orderIds)
                .order('created_at', { ascending: true });

            setOrderItems(itemsData || []);
        } else {
            setOrderItems([]);
        }

        const { data: callsData } = await supabase
            .from('waiter_calls')
            .select('*')
            .eq('tenant_id', NANIM_CONFIG.tenantId)
            .eq('branch_id', branchId)
            .eq('status', 'calling')
            .order('created_at', { ascending: false });

        setWaiterCalls(callsData || []);
        setLoading(false);
    }, [branchId]);

    useEffect(() => {
        fetchKitchenData(true);

        const channel = supabase
            .channel(`nanim-kitchen-${branchId}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'orders' },
                () => fetchKitchenData(false)
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'order_items' },
                () => fetchKitchenData(false)
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'waiter_calls' },
                () => fetchKitchenData(false)
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [branchId, fetchKitchenData]);

    const updateItemStatus = async (itemId, status) => {
        await supabase.from('order_items').update({ item_status: status }).eq('id', itemId);
        fetchKitchenData(false);
    };

    const closeOrder = async (orderId) => {
        await supabase
            .from('orders')
            .update({ status: 'completed', payment_status: 'paid' })
            .eq('id', orderId);

        if (activeOrderId === orderId) setActiveOrderId(null);
        fetchKitchenData(false);
    };

    const resolveCall = async (callId) => {
        await supabase
            .from('waiter_calls')
            .update({ status: 'resolved', resolved_at: new Date().toISOString() })
            .eq('id', callId);
        fetchKitchenData(false);
    };

    const getSortedItemsForOrder = (orderId) => {
        const items = orderItems.filter((it) => it.order_id === orderId);
        // Topshirilmagan (served emas) taomlar tepada, topshirilganlari pastda
        return [...items].sort((a, b) => {
            const aServed = a.item_status === 'served' ? 1 : 0;
            const bServed = b.item_status === 'served' ? 1 : 0;
            if (aServed !== bServed) return aServed - bServed;

            const batchDiff = (Number(b.batch_number) || 1) - (Number(a.batch_number) || 1);
            if (batchDiff !== 0) return batchDiff;

            return new Date(b.created_at) - new Date(a.created_at);
        });
    };

    const selectedOrder = orders.find((o) => o.id === activeOrderId) || null;
    const selectedOrderItems = selectedOrder ? getSortedItemsForOrder(selectedOrder.id) : [];

    return (
        <div className="min-h-screen bg-slate-950 text-white p-4 sm:p-6 font-sans">
            {/* Yuqori panel */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-6">
                <div>
                    <h1 className="text-2xl font-black tracking-tight">{NANIM_CONFIG.name} — Oshxona / KDS</h1>
                    <p className="text-xs text-slate-400 mt-0.5">
                        Yangi taomlar yuqorida, topshirilganlari pastda xiralashgan holda ko‘rinadi
                    </p>
                </div>

                <div className="flex items-center gap-2 bg-slate-900 p-1 rounded-xl border border-slate-800">
                    {NANIM_CONFIG.branches.map((b) => (
                        <button
                            key={b.id}
                            onClick={() => setBranchId(b.id)}
                            className={`px-4 py-2 rounded-lg text-xs font-bold transition ${branchId === b.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                                }`}
                        >
                            {b.name}
                        </button>
                    ))}
                </div>
            </div>

            {/* Ofitsiant chaqiruvlari */}
            {waiterCalls.length > 0 && (
                <div className="mb-6 bg-amber-500/15 border border-amber-500/50 rounded-2xl p-4">
                    <div className="text-xs font-black uppercase text-amber-400 mb-3">
                        🔔 Ofitsiant chaqiruvlari ({waiterCalls.length})
                    </div>
                    <div className="flex flex-wrap gap-3">
                        {waiterCalls.map((call) => (
                            <div
                                key={call.id}
                                className="bg-slate-900 border border-amber-500/40 rounded-xl px-4 py-2.5 flex items-center gap-3"
                            >
                                <span className="text-sm font-black text-amber-300">{call.table_number}-stol chaqiryapti</span>
                                <button
                                    onClick={() => resolveCall(call.id)}
                                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black px-3 py-1.5 rounded-lg"
                                >
                                    Keldim
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Faol stol buyurtmalari */}
            {loading ? (
                <div className="text-center py-16 text-slate-400 font-bold">Buyurtmalar yuklanmoqda...</div>
            ) : orders.length === 0 ? (
                <div className="text-center py-16 bg-slate-900/50 border border-slate-800 rounded-3xl text-slate-400">
                    Hozircha faol stol buyurtmalari yo‘q.
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {orders.map((order) => {
                        const items = getSortedItemsForOrder(order.id);
                        const activeCount = items.filter((i) => i.item_status !== 'served').length;

                        return (
                            <div
                                key={order.id}
                                onClick={() => setActiveOrderId(order.id)}
                                className="bg-slate-900 border border-slate-800 hover:border-emerald-500/60 rounded-2xl p-4 cursor-pointer transition flex flex-col justify-between"
                            >
                                <div>
                                    <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3">
                                        <div className="flex items-center gap-2">
                                            <span className="text-lg font-black text-emerald-400">{order.table_number}-stol</span>
                                            <span className="text-[11px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-md font-bold">
                                                {activeCount} ta faol
                                            </span>
                                        </div>
                                        <span className="text-xs font-extrabold text-slate-200">{formatUZS(order.total_price)}</span>
                                    </div>

                                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                                        {items.map((item) => {
                                            const isServed = item.item_status === 'served';
                                            return (
                                                <div
                                                    key={item.id}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${isServed
                                                            ? 'bg-slate-950/40 border-slate-800/50 opacity-45'
                                                            : 'bg-slate-800/70 border-slate-700'
                                                        }`}
                                                >
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 font-bold">
                                                                #{item.batch_number || 1}-bosqich
                                                            </span>
                                                            <span className={`text-xs font-bold truncate ${isServed ? 'line-through text-slate-400' : 'text-white'}`}>
                                                                {item.item_name} × {item.quantity}
                                                            </span>
                                                        </div>
                                                        <span className="text-[10px] text-slate-400 block mt-0.5">
                                                            Holati: {STATUS_LABELS[item.item_status] || 'Yangi'}
                                                        </span>
                                                    </div>

                                                    {!isServed && (
                                                        <button
                                                            onClick={() => updateItemStatus(item.id, NEXT_STATUS[item.item_status] || 'ready')}
                                                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 whitespace-nowrap"
                                                        >
                                                            {item.item_status === 'new'
                                                                ? 'Boshlash'
                                                                : item.item_status === 'preparing'
                                                                    ? 'Tayyor'
                                                                    : 'Topshirildi'}
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                                    <span>Kattalashtirib ko‘rish uchun bosing</span>
                                    <span className="text-emerald-400 font-bold">Ochish →</span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Katta scroll modal oyna */}
            {selectedOrder && (
                <div
                    onClick={() => setActiveOrderId(null)}
                    className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-slate-900 border border-slate-700 w-full max-w-2xl max-h-[88vh] rounded-3xl flex flex-col overflow-hidden shadow-2xl"
                    >
                        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
                            <div>
                                <h2 className="text-xl font-black text-white">{selectedOrder.table_number}-stol — Buyurtma tafsilotlari</h2>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    Jami hisob: <strong className="text-emerald-400">{formatUZS(selectedOrder.total_price)}</strong>
                                </p>
                            </div>
                            <button
                                onClick={() => setActiveOrderId(null)}
                                className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 text-white font-bold"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-2.5 flex-1">
                            {selectedOrderItems.map((item) => {
                                const isServed = item.item_status === 'served';
                                return (
                                    <div
                                        key={item.id}
                                        className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${isServed
                                                ? 'bg-slate-950/50 border-slate-800/50 opacity-45'
                                                : 'bg-slate-800 border-slate-700'
                                            }`}
                                    >
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs bg-slate-900 text-amber-300 px-2 py-0.5 rounded font-bold">
                                                    {item.batch_number || 1}-bosqich
                                                </span>
                                                <span className={`text-sm font-black ${isServed ? 'line-through text-slate-400' : 'text-white'}`}>
                                                    {item.item_name} — {item.quantity} dona
                                                </span>
                                            </div>
                                            <span className="text-xs text-slate-400 mt-1 block">
                                                Holati: <strong>{STATUS_LABELS[item.item_status] || 'Yangi'}</strong> • {formatUZS(item.unit_price * item.quantity)}
                                            </span>
                                        </div>

                                        <div className="flex items-center gap-1.5">
                                            {['preparing', 'ready', 'served'].map((st) => (
                                                <button
                                                    key={st}
                                                    onClick={() => updateItemStatus(item.id, st)}
                                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${item.item_status === st
                                                            ? 'bg-emerald-500 text-slate-950'
                                                            : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
                                                        }`}
                                                >
                                                    {STATUS_LABELS[st]}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-between gap-3">
                            <button
                                onClick={() => setActiveOrderId(null)}
                                className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold"
                            >
                                Yopish
                            </button>
                            <button
                                onClick={() => closeOrder(selectedOrder.id)}
                                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black"
                            >
                                Hisobni yopish (To‘landi)
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}