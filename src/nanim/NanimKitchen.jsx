import React, { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../supabase';
import { NANIM_CONFIG, formatUZS } from './config';

const STATUS_LABELS = {
    new: 'Yangi',
    preparing: 'Tayyorlanmoqda',
    ready: 'Tayyor',
    served: 'Yopildi',
};

const NEXT_STATUS = {
    new: 'preparing',
    preparing: 'ready',
    ready: 'served',
    served: 'served',
};

const STATUS_PRIORITY = {
    new: 0,
    preparing: 1,
    ready: 2,
    served: 3,
};

export default function NanimKitchen() {
    const queryParams = new URLSearchParams(window.location.search);
    const initialBranch = Number(queryParams.get('branch')) || NANIM_CONFIG.branches[0].id;

    const [branchId, setBranchId] = useState(initialBranch);
    const [orders, setOrders] = useState([]);
    const [orderItems, setOrderItems] = useState([]);
    const [waiterCalls, setWaiterCalls] = useState([]);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [activeOrderId, setActiveOrderId] = useState(null);
    const [busyId, setBusyId] = useState(null);

    const [soundEnabled, setSoundEnabled] = useState(false);
    const [wakeLockActive, setWakeLockActive] = useState(false);

    const audioCtxRef = useRef(null);
    const soundEnabledRef = useRef(false);
    const wakeLockRef = useRef(null);

    useEffect(() => {
        soundEnabledRef.current = soundEnabled;
    }, [soundEnabled]);

    const requestWakeLock = useCallback(async () => {
        if (!('wakeLock' in navigator)) return;
        try {
            if (wakeLockRef.current) return;
            const lock = await navigator.wakeLock.request('screen');
            wakeLockRef.current = lock;
            setWakeLockActive(true);
            lock.addEventListener('release', () => {
                wakeLockRef.current = null;
                setWakeLockActive(false);
            });
        } catch {
            setWakeLockActive(false);
        }
    }, []);

    useEffect(() => {
        requestWakeLock();
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                requestWakeLock();
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibility);
            if (wakeLockRef.current) {
                wakeLockRef.current.release().catch(() => { });
                wakeLockRef.current = null;
            }
        };
    }, [requestWakeLock]);

    const playNotificationSound = useCallback((type = 'order') => {
        if (!soundEnabledRef.current) return;
        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return;
            if (!audioCtxRef.current) {
                audioCtxRef.current = new AudioContextClass();
            }
            const ctx = audioCtxRef.current;
            if (ctx.state === 'suspended') {
                ctx.resume().catch(() => { });
            }

            const now = ctx.currentTime;
            const notes = type === 'waiter' ? [987.77, 1318.51, 987.77] : [880, 1174.66];

            notes.forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now + idx * 0.18);

                gain.gain.setValueAtTime(0.001, now + idx * 0.18);
                gain.gain.exponentialRampToValueAtTime(0.32, now + idx * 0.18 + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.34);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + idx * 0.18);
                osc.stop(now + idx * 0.18 + 0.35);
            });
        } catch {
            // ignore
        }
    }, []);

    const handleToggleSound = () => {
        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!audioCtxRef.current && AudioContextClass) {
                audioCtxRef.current = new AudioContextClass();
            }
            if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
                audioCtxRef.current.resume().catch(() => { });
            }
        } catch {
            // ignore
        }

        const next = !soundEnabled;
        setSoundEnabled(next);
        soundEnabledRef.current = next;
        requestWakeLock();
        if (next) playNotificationSound('order');
    };

    const fetchKitchenData = useCallback(
        async (isFirst = false) => {
            if (isFirst) {
                setLoading(true);
                setErrorMsg('');
            }

            try {
                const { data: ordersData, error: ordersErr } = await supabase
                    .from('orders')
                    .select('*')
                    .eq('tenant_id', NANIM_CONFIG.tenantId)
                    .eq('branch_id', Number(branchId))
                    .not('status', 'in', '("completed","cancelled")')
                    .order('id', { ascending: false });

                if (ordersErr) throw ordersErr;

                const activeOrders = ordersData || [];
                setOrders(activeOrders);

                if (activeOrders.length > 0) {
                    const orderIds = activeOrders.map((o) => o.id);
                    const { data: itemsData, error: itemsErr } = await supabase
                        .from('order_items')
                        .select('*')
                        .in('order_id', orderIds)
                        .order('id', { ascending: true });

                    if (itemsErr) throw itemsErr;
                    setOrderItems(itemsData || []);
                } else {
                    setOrderItems([]);
                }

                const { data: callsData, error: callsErr } = await supabase
                    .from('waiter_calls')
                    .select('*')
                    .eq('tenant_id', NANIM_CONFIG.tenantId)
                    .eq('branch_id', Number(branchId))
                    .eq('status', 'calling')
                    .order('id', { ascending: false });

                if (callsErr) throw callsErr;
                setWaiterCalls(callsData || []);
                setErrorMsg('');
            } catch (err) {
                setErrorMsg(err?.message || 'Ma’lumotlarni yuklashda xatolik yuz berdi.');
            } finally {
                setLoading(false);
            }
        },
        [branchId]
    );

    useEffect(() => {
        setActiveOrderId(null);
        fetchKitchenData(true);

        const channel = supabase
            .channel(`nanim-kitchen-${NANIM_CONFIG.tenantId}-${branchId}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'orders' },
                (payload) => {
                    const row = payload.new || payload.old;
                    if (
                        row?.tenant_id === NANIM_CONFIG.tenantId &&
                        Number(row?.branch_id) === Number(branchId)
                    ) {
                        if (payload.eventType === 'INSERT') playNotificationSound('order');
                        fetchKitchenData(false);
                    }
                }
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'order_items' },
                (payload) => {
                    if (payload.eventType === 'INSERT') playNotificationSound('order');
                    fetchKitchenData(false);
                }
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'waiter_calls' },
                (payload) => {
                    const row = payload.new || payload.old;
                    if (
                        row?.tenant_id === NANIM_CONFIG.tenantId &&
                        Number(row?.branch_id) === Number(branchId)
                    ) {
                        if (payload.eventType === 'INSERT') playNotificationSound('waiter');
                        fetchKitchenData(false);
                    }
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [branchId, fetchKitchenData, playNotificationSound]);

    const updateItemStatus = async (itemId, nextStatus) => {
        setBusyId(itemId);
        const { error } = await supabase
            .from('order_items')
            .update({ item_status: nextStatus })
            .eq('id', itemId);

        setBusyId(null);
        if (!error) fetchKitchenData(false);
    };

    const closeOrder = async (orderId) => {
        setBusyId(orderId);
        const { error } = await supabase
            .from('orders')
            .update({ status: 'completed', payment_status: 'paid' })
            .eq('id', orderId)
            .eq('tenant_id', NANIM_CONFIG.tenantId);

        setBusyId(null);
        if (!error) {
            if (activeOrderId === orderId) setActiveOrderId(null);
            fetchKitchenData(false);
        }
    };

    const resolveCall = async (callId) => {
        setBusyId(callId);
        const { error } = await supabase
            .from('waiter_calls')
            .update({ status: 'resolved', resolved_at: new Date().toISOString() })
            .eq('id', callId);

        setBusyId(null);
        if (!error) fetchKitchenData(false);
    };

    const getSortedItemsForOrder = (orderId) => {
        const items = orderItems.filter((it) => it.order_id === orderId);
        return [...items].sort((a, b) => {
            const aServed = a.item_status === 'served' ? 1 : 0;
            const bServed = b.item_status === 'served' ? 1 : 0;
            if (aServed !== bServed) return aServed - bServed;

            const batchDiff = (Number(b.batch_number) || 1) - (Number(a.batch_number) || 1);
            if (batchDiff !== 0) return batchDiff;

            const prioDiff =
                (STATUS_PRIORITY[a.item_status] ?? 9) - (STATUS_PRIORITY[b.item_status] ?? 9);
            if (prioDiff !== 0) return prioDiff;

            return Number(b.id) - Number(a.id);
        });
    };

    const selectedOrder = orders.find((o) => o.id === activeOrderId) || null;
    const selectedOrderItems = selectedOrder ? getSortedItemsForOrder(selectedOrder.id) : [];
    const currentBranchName =
        NANIM_CONFIG.branches.find((b) => b.id === Number(branchId))?.name || `Filial #${branchId}`;

    return (
        <div className="min-h-screen bg-slate-950 text-white p-4 sm:p-6 font-sans">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-6">
                <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <h1 className="text-xl sm:text-2xl font-black tracking-tight">
                            {NANIM_CONFIG.name} — KDS ({currentBranchName})
                        </h1>
                        <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${wakeLockActive
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-slate-800 text-slate-400 border-slate-700'
                                }`}
                        >
                            {wakeLockActive ? 'Ekran yoniq rejim' : 'Oddiy ekran'}
                        </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                        Faol taomlar yuqorida, yopilganlari pastda xiralashgan holda ko‘rinadi
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={handleToggleSound}
                        className={`px-4 py-2 rounded-xl text-xs font-black transition flex items-center gap-2 border cursor-pointer ${soundEnabled
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                                : 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500 animate-pulse'
                            }`}
                    >
                        {soundEnabled ? '🔊 Ovoz yoqilgan' : '🔇 Ovozni yoqish'}
                    </button>

                    <div className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
                        {NANIM_CONFIG.branches.map((b) => (
                            <button
                                key={b.id}
                                type="button"
                                onClick={() => setBranchId(b.id)}
                                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${Number(branchId) === b.id
                                        ? 'bg-emerald-500 text-slate-950'
                                        : 'text-slate-300 hover:bg-slate-800'
                                    }`}
                            >
                                {b.name}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {errorMsg && (
                <div className="mb-6 bg-rose-500/15 border border-rose-500/40 text-rose-200 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs">
                    <span>{errorMsg}</span>
                    <button
                        type="button"
                        onClick={() => fetchKitchenData(true)}
                        className="bg-rose-500 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                        Qayta yuklash
                    </button>
                </div>
            )}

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
                                <span className="text-sm font-black text-amber-300">
                                    {call.table_number}-stol chaqiryapti
                                </span>
                                <button
                                    type="button"
                                    disabled={busyId === call.id}
                                    onClick={() => resolveCall(call.id)}
                                    className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-black px-3 py-1.5 rounded-lg cursor-pointer"
                                >
                                    Keldim
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {loading ? (
                <div className="text-center py-16 text-slate-400 font-bold">
                    Buyurtmalar yuklanmoqda...
                </div>
            ) : orders.length === 0 ? (
                <div className="text-center py-16 bg-slate-900/50 border border-slate-800 rounded-3xl text-slate-400">
                    {currentBranchName} da hozircha faol stol buyurtmalari yo‘q.
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {orders.map((order) => {
                        const items = getSortedItemsForOrder(order.id);
                        const activeCount = items.filter((i) => i.item_status !== 'served').length;

                        return (
                            <div
                                key={order.id}
                                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between"
                            >
                                <div>
                                    <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3 gap-2">
                                        <div className="flex items-center gap-2">
                                            <span className="text-lg font-black text-emerald-400">
                                                {order.table_number}-stol
                                            </span>
                                            <span className="text-[11px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-md font-bold">
                                                {activeCount} ta faol
                                            </span>
                                        </div>
                                        <span className="text-xs font-extrabold text-slate-200">
                                            {formatUZS(order.total_price)}
                                        </span>
                                    </div>

                                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                        {items.map((item) => {
                                            const st = item.item_status || 'new';
                                            const isServed = st === 'served';

                                            return (
                                                <div
                                                    key={item.id}
                                                    className={`p-2.5 rounded-xl border flex flex-col gap-2 transition ${isServed
                                                            ? 'bg-slate-950/40 border-slate-800/50 opacity-45'
                                                            : 'bg-slate-800/70 border-slate-700'
                                                        }`}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 font-bold shrink-0">
                                                                #{item.batch_number || 1}
                                                            </span>
                                                            <span
                                                                className={`text-xs font-bold truncate ${isServed ? 'line-through text-slate-400' : 'text-white'
                                                                    }`}
                                                            >
                                                                {item.item_name} × {item.quantity}
                                                            </span>
                                                        </div>
                                                        <span className="text-[10px] font-bold text-slate-300 shrink-0">
                                                            {STATUS_LABELS[st] || 'Yangi'}
                                                        </span>
                                                    </div>

                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <button
                                                            type="button"
                                                            disabled={busyId === item.id || st === 'preparing'}
                                                            onClick={() => updateItemStatus(item.id, 'preparing')}
                                                            className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${st === 'preparing'
                                                                    ? 'bg-amber-500 text-slate-950'
                                                                    : 'bg-slate-900 hover:bg-slate-700 text-slate-200'
                                                                }`}
                                                        >
                                                            Tayyorlanmoqda
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={busyId === item.id || st === 'ready'}
                                                            onClick={() => updateItemStatus(item.id, 'ready')}
                                                            className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${st === 'ready'
                                                                    ? 'bg-sky-400 text-slate-950'
                                                                    : 'bg-slate-900 hover:bg-slate-700 text-slate-200'
                                                                }`}
                                                        >
                                                            Tayyor
                                                        </button>
                                                        {!isServed && (
                                                            <button
                                                                type="button"
                                                                disabled={busyId === item.id}
                                                                onClick={() => updateItemStatus(item.id, 'served')}
                                                                className="px-2 py-1 rounded-lg text-[10px] font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
                                                            >
                                                                Yopish
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
                                    <button
                                        type="button"
                                        onClick={() => setActiveOrderId(order.id)}
                                        className="text-slate-300 hover:text-white font-bold cursor-pointer"
                                    >
                                        Batafsil →
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busyId === order.id}
                                        onClick={() => closeOrder(order.id)}
                                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-[11px] font-black cursor-pointer"
                                    >
                                        Hisobni yopish
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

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
                                <h2 className="text-xl font-black text-white">
                                    {selectedOrder.table_number}-stol — Buyurtma tafsilotlari
                                </h2>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    Jami hisob:{' '}
                                    <strong className="text-emerald-400">
                                        {formatUZS(selectedOrder.total_price)}
                                    </strong>
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveOrderId(null)}
                                className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-2.5 flex-1">
                            {selectedOrderItems.map((item) => {
                                const st = item.item_status || 'new';
                                const isServed = st === 'served';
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
                                                    #{item.batch_number || 1}-bosqich
                                                </span>
                                                <span
                                                    className={`text-sm font-black ${isServed ? 'line-through text-slate-400' : 'text-white'
                                                        }`}
                                                >
                                                    {item.item_name} — {item.quantity} dona
                                                </span>
                                            </div>
                                            <span className="text-xs text-slate-400 mt-1 block">
                                                Holati: <strong>{STATUS_LABELS[st] || 'Yangi'}</strong> •{' '}
                                                {formatUZS(item.unit_price * item.quantity)}
                                            </span>
                                        </div>

                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {[
                                                { key: 'preparing', label: 'Tayyorlanmoqda' },
                                                { key: 'ready', label: 'Tayyor' },
                                                { key: 'served', label: 'Yopish' },
                                            ].map((btn) => (
                                                <button
                                                    key={btn.key}
                                                    type="button"
                                                    disabled={busyId === item.id}
                                                    onClick={() => updateItemStatus(item.id, btn.key)}
                                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${st === btn.key
                                                            ? 'bg-emerald-500 text-slate-950'
                                                            : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
                                                        }`}
                                                >
                                                    {btn.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-between gap-3">
                            <button
                                type="button"
                                onClick={() => setActiveOrderId(null)}
                                className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                            >
                                Yopish
                            </button>
                            <button
                                type="button"
                                disabled={busyId === selectedOrder.id}
                                onClick={() => closeOrder(selectedOrder.id)}
                                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer"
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