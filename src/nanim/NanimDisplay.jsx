import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabase';
import { NANIM_CONFIG } from './config';

function formatRemaining(isoDate) {
    if (!isoDate) return 'Tez orada';
    const diffMs = new Date(isoDate).getTime() - Date.now();
    const diffMin = Math.ceil(diffMs / 60000);
    if (diffMin <= 0) return 'Tayyorlanmoqda';
    return `~${diffMin} daqiqa`;
}

export default function NanimDisplay() {
    const queryParams = new URLSearchParams(window.location.search);
    const initialBranch = Number(queryParams.get('branch')) || NANIM_CONFIG.branches[0].id;

    const [branchId, setBranchId] = useState(initialBranch);
    const [orders, setOrders] = useState([]);
    const [orderItems, setOrderItems] = useState([]);
    const [, setTick] = useState(0);

    const fetchDisplayData = useCallback(async () => {
        const { data: ordersData } = await supabase
            .from('orders')
            .select('*')
            .eq('tenant_id', NANIM_CONFIG.tenantId)
            .eq('branch_id', branchId)
            .not('status', 'in', '("completed","cancelled")')
            .order('created_at', { ascending: true });

        const activeOrders = ordersData || [];
        setOrders(activeOrders);

        if (activeOrders.length > 0) {
            const ids = activeOrders.map((o) => o.id);
            const { data: itemsData } = await supabase
                .from('order_items')
                .select('*')
                .in('order_id', ids);
            setOrderItems(itemsData || []);
        } else {
            setOrderItems([]);
        }
    }, [branchId]);

    useEffect(() => {
        fetchDisplayData();

        const channel = supabase
            .channel(`nanim-display-${branchId}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'orders' },
                () => fetchDisplayData()
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'order_items' },
                () => fetchDisplayData()
            )
            .subscribe();

        const interval = setInterval(() => setTick((t) => t + 1), 15000);

        return () => {
            supabase.removeChannel(channel);
            clearInterval(interval);
        };
    }, [branchId, fetchDisplayData]);

    // Buyurtmadagi faol (topshirilmagan) taomlarga qarab "Tayyorlanmoqda" yoki "Tayyor" ga ajratamiz
    const preparingOrders = [];
    const readyOrders = [];

    orders.forEach((order) => {
        const items = orderItems.filter((i) => i.order_id === order.id && i.item_status !== 'served');
        if (items.length === 0) return;

        const hasUnready = items.some((i) => i.item_status !== 'ready');
        if (hasUnready) {
            preparingOrders.push(order);
        } else {
            readyOrders.push(order);
        }
    });

    return (
        <div className="min-h-screen bg-slate-950 text-white p-6 font-sans">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-6">
                <div>
                    <h1 className="text-3xl font-black tracking-tight">{NANIM_CONFIG.name}</h1>
                    <p className="text-sm text-slate-400">Buyurtmalar holati va taxminiy tayyor bo‘lish vaqti</p>
                </div>

                <div className="flex gap-2 bg-slate-900 p-1 rounded-xl border border-slate-800">
                    {NANIM_CONFIG.branches.map((b) => (
                        <button
                            key={b.id}
                            onClick={() => setBranchId(b.id)}
                            className={`px-4 py-2 rounded-lg text-xs font-bold ${branchId === b.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
                                }`}
                        >
                            {b.name}
                        </button>
                    ))}
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Tayyorlanmoqda */}
                <div className="bg-slate-900/70 border border-amber-500/30 rounded-3xl p-5">
                    <h2 className="text-xl font-black text-amber-400 mb-4">⏳ Tayyorlanmoqda</h2>
                    {preparingOrders.length === 0 ? (
                        <p className="text-slate-500 text-sm">Hozircha kutilayotgan buyurtmalar yo‘q</p>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            {preparingOrders.map((o) => (
                                <div
                                    key={o.id}
                                    className="bg-slate-950 border border-slate-800 rounded-2xl p-4 text-center"
                                >
                                    <div className="text-2xl font-black text-white">{o.table_number}-stol</div>
                                    <div className="text-sm font-extrabold text-amber-400 mt-1">
                                        {formatRemaining(o.estimated_ready_at)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Tayyor */}
                <div className="bg-slate-900/70 border border-emerald-500/40 rounded-3xl p-5">
                    <h2 className="text-xl font-black text-emerald-400 mb-4">✅ Tayyor</h2>
                    {readyOrders.length === 0 ? (
                        <p className="text-slate-500 text-sm">Tayyor bo‘lgan buyurtmalar yo‘q</p>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            {readyOrders.map((o) => (
                                <div
                                    key={o.id}
                                    className="bg-emerald-500/15 border border-emerald-500/50 rounded-2xl p-4 text-center"
                                >
                                    <div className="text-2xl font-black text-emerald-300">{o.table_number}-stol</div>
                                    <div className="text-xs font-bold text-emerald-200 mt-1">Olib borilmoqda</div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}