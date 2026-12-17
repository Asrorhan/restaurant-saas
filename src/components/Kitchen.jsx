import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { translations } from '../translations';

const CHAYXANA_TENANT_ID = 1;

function Kitchen() {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [lang, setLang] = useState('ru');

    const t = translations[lang];

    const fetchOrders = async () => {
        setLoading(true);

        const { data, error } = await supabase
            .from('orders')
            .select(`
                *,
                order_items (
                    *,
                    menu_items (name, price)
                )
            `)
            .eq('tenant_id', CHAYXANA_TENANT_ID)
            .in('status', ['new', 'in_prep', 'ready'])
            .order('created_at', { ascending: true });

        if (!error) {
            setOrders(data || []);
        }

        setLoading(false);
    };

    const playAlertSound = () => {
        try {
            const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, audioCtx.currentTime);

            gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.5);

            osc.connect(gain);
            gain.connect(audioCtx.destination);

            osc.start();
            osc.stop(audioCtx.currentTime + 0.5);
        } catch (err) {
            console.log("Audio error:", err);
        }
    };

    useEffect(() => {
        fetchOrders();

        const channel = supabase
            .channel(`kds-realtime-chayxana-${CHAYXANA_TENANT_ID}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'orders',
                    filter: `tenant_id=eq.${CHAYXANA_TENANT_ID}`
                },
                (payload) => {
                    if (payload.eventType === 'INSERT') {
                        playAlertSound();
                    }
                    fetchOrders();
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, []);

    const updateStatus = async (orderId, newStatus) => {
        const { error } = await supabase
            .from('orders')
            .update({ status: newStatus })
            .eq('id', orderId)
            .eq('tenant_id', CHAYXANA_TENANT_ID);

        if (!error) {
            fetchOrders();
        }
    };

    if (loading) {
        return <div className="p-8 text-center text-slate-400 font-bold">...</div>;
    }

    return (
        <div className="min-h-screen bg-slate-900 text-slate-100 p-6 font-sans">
            <div className="flex justify-end gap-1 mb-4">
                {['ru', 'lv', 'en', 'uz'].map((l) => (
                    <button
                        key={l}
                        onClick={() => setLang(l)}
                        className={`px-2.5 py-1 text-[10px] font-black rounded-lg uppercase border transition ${lang === l
                            ? 'bg-amber-500 text-slate-950 border-amber-500'
                            : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'
                            }`}
                    >
                        {l}
                    </button>
                ))}
            </div>

            <header className="flex justify-between items-center mb-8 border-b border-slate-800 pb-4">
                <div>
                    <h1 className="text-2xl font-black text-white">
                        {lang === 'ru' ? 'КУХОННЫЙ ДИСПЛЕЙ (KDS)' : lang === 'lv' ? 'VIRTUVES EKRĀNS (KDS)' : lang === 'en' ? 'KITCHEN DISPLAY SYSTEM' : 'OSHXONA EKRANI (KDS)'}
                    </h1>
                    <p className="text-xs text-emerald-400 font-bold flex items-center gap-1">
                        ● Real-time Live
                    </p>
                </div>
                <div className="text-right">
                    <span className="text-3xl font-extrabold text-slate-400">{orders.length}</span>
                    <span className="text-xs text-slate-500 block font-semibold">{t.activeOrders}</span>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {orders.map((order) => {
                    const isNew = order.status === 'new';
                    const isInPrep = order.status === 'in_prep';
                    const isRemote = order.order_type === 'booking' || order.order_type === 'pickup';

                    return (
                        <div
                            key={order.id}
                            className={`bg-slate-800 rounded-2xl border-2 p-5 flex flex-col justify-between ${isNew ? 'border-red-500 animate-pulse' : isInPrep ? 'border-amber-500' : 'border-emerald-500'
                                }`}
                        >
                            <div>
                                <div className="flex justify-between items-center border-b border-slate-700 pb-2 mb-3">
                                    <span className="text-xs font-black uppercase px-2 py-0.5 rounded bg-slate-700 text-sky-400">
                                        {order.order_type === 'dine_in'
                                            ? `${t.table}${order.table_number}`
                                            : order.order_type === 'pickup'
                                                ? t.takeaway
                                                : t.booking}
                                    </span>
                                    <span className="text-xs text-slate-400">
                                        {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                </div>

                                {isRemote && order.delivery_address && (
                                    <div className="bg-amber-500/10 border border-amber-500/20 p-2 rounded-xl mb-3 text-xs text-amber-300 font-semibold">
                                        📌 {order.delivery_address}
                                    </div>
                                )}

                                <div className="space-y-2 mb-4">
                                    {order.order_items?.map((item) => {
                                        const price = item.unit_price || item.price_at_time || item.menu_items?.price || 0;
                                        const itemTotal = price * item.quantity;

                                        return (
                                            <div key={item.id} className="flex justify-between items-center text-sm bg-slate-900/40 p-2 rounded-xl">
                                                <div className="flex items-center">
                                                    <span className="font-bold text-white mr-2">{item.quantity}x</span>
                                                    <span className="text-slate-300">
                                                        {item.item_name || item.menu_items?.name || 'Taom'}
                                                    </span>
                                                </div>
                                                <span className="text-xs font-black text-emerald-400">
                                                    €{Number(itemTotal).toFixed(2)}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div>
                                <div className="flex justify-between items-center pt-2 pb-3 border-t border-slate-700 mb-3">
                                    <span className="text-xs text-slate-400 font-bold">{t.total}</span>
                                    <span className="text-base font-black text-emerald-400">
                                        €{Number(order.total_price || 0).toFixed(2)}
                                    </span>
                                </div>

                                <div className="pt-1">
                                    {isNew && (
                                        <button
                                            onClick={() => updateStatus(order.id, 'in_prep')}
                                            className="w-full bg-amber-500 text-slate-950 font-black py-2 rounded-xl text-sm"
                                        >
                                            {lang === 'ru' ? 'ГОТОВИТЬ' : lang === 'lv' ? 'SĀKT GATAVOT' : lang === 'en' ? 'START PREPARING' : 'TAYYORLASHNI BOSHLASH'}
                                        </button>
                                    )}

                                    {isInPrep && (
                                        <button
                                            onClick={() => updateStatus(order.id, 'ready')}
                                            className="w-full bg-emerald-500 text-slate-950 font-black py-2 rounded-xl text-sm"
                                        >
                                            {lang === 'ru' ? 'ГОТОВО' : lang === 'lv' ? 'GATAVS' : lang === 'en' ? 'MARK AS READY' : 'TAYYOR BO\'LDI'}
                                        </button>
                                    )}

                                    {order.status === 'ready' && (
                                        <button
                                            onClick={() => updateStatus(order.id, 'completed')}
                                            className="w-full bg-slate-700 text-slate-300 font-bold py-2 rounded-xl text-sm"
                                        >
                                            {t.completeBtn}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default Kitchen;