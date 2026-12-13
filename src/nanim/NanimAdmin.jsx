import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabase';
import Login from '../components/Login';
import { NANIM_CONFIG } from './config';
import NanimStatsTab from './NanimStatsTab';
import NanimMenuTab from './NanimMenuTab';

export default function NanimAdmin() {
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('orders');

    const [orders, setOrders] = useState([]);
    const [orderItems, setOrderItems] = useState([]);
    const [categories, setCategories] = useState([]);
    const [menuItems, setMenuItems] = useState([]);
    const [branchesData, setBranchesData] = useState([]);

    const [settingsBranchId, setSettingsBranchId] = useState(NANIM_CONFIG.branches[0].id);
    const [branchForm, setBranchForm] = useState({
        is_open: true,
        open_time: '09:00',
        close_time: '23:00',
    });

    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => setSession(session));
        return () => subscription.unsubscribe();
    }, []);

    const fetchAllData = useCallback(async () => {
        setLoading(true);

        const [{ data: catData }, { data: itemData }, { data: ordersData }, { data: brData }] =
            await Promise.all([
                supabase
                    .from('categories')
                    .select('*')
                    .eq('tenant_id', NANIM_CONFIG.tenantId)
                    .order('sort_order', { ascending: true }),
                supabase
                    .from('menu_items')
                    .select('*')
                    .eq('tenant_id', NANIM_CONFIG.tenantId)
                    .order('created_at', { ascending: false }),
                supabase
                    .from('orders')
                    .select('*')
                    .eq('tenant_id', NANIM_CONFIG.tenantId)
                    .order('created_at', { ascending: false }),
                supabase
                    .from('branches')
                    .select('*')
                    .eq('tenant_id', NANIM_CONFIG.tenantId)
                    .order('id', { ascending: true }),
            ]);

        setCategories(catData || []);
        setMenuItems(itemData || []);

        const allOrders = ordersData || [];
        setOrders(allOrders);

        if (allOrders.length > 0) {
            const ids = allOrders.map((o) => o.id);
            const { data: itemsData } = await supabase
                .from('order_items')
                .select('*')
                .in('order_id', ids);
            setOrderItems(itemsData || []);
        } else {
            setOrderItems([]);
        }

        if (brData) {
            setBranchesData(brData);
            const current = brData.find((b) => b.id === Number(settingsBranchId)) || brData[0];
            if (current) {
                setBranchForm({
                    is_open: current.is_open ?? true,
                    open_time: (current.open_time || '09:00').slice(0, 5),
                    close_time: (current.close_time || '23:00').slice(0, 5),
                });
            }
        }

        setLoading(false);
    }, [settingsBranchId]);

    useEffect(() => {
        fetchAllData();
    }, [fetchAllData]);

    const handleUpdateOrderStatus = async (orderId, status) => {
        await supabase.from('orders').update({ status }).eq('id', orderId);
        fetchAllData();
    };

    const handleSelectSettingsBranch = (id) => {
        setSettingsBranchId(id);
        const found = branchesData.find((b) => b.id === Number(id));
        if (found) {
            setBranchForm({
                is_open: found.is_open ?? true,
                open_time: (found.open_time || '09:00').slice(0, 5),
                close_time: (found.close_time || '23:00').slice(0, 5),
            });
        }
    };

    const handleSaveBranchSettings = async (e) => {
        e.preventDefault();
        const { error } = await supabase
            .from('branches')
            .update({
                is_open: branchForm.is_open,
                open_time: branchForm.open_time,
                close_time: branchForm.close_time,
            })
            .eq('id', Number(settingsBranchId));

        if (error) {
            alert('Xatolik: ' + error.message);
        } else {
            alert('Ish vaqti muvaffaqiyatli saqlandi!');
            fetchAllData();
        }
    };

    if (!session) return <Login onLoginSuccess={(sess) => setSession(sess)} />;
    if (loading) {
        return <div className="p-8 text-center font-bold text-slate-500">Yuklanmoqda...</div>;
    }

    return (
        <div className="max-w-4xl mx-auto p-4 sm:p-6 font-sans bg-slate-50 min-h-screen">
            <div className="flex flex-wrap justify-between items-center gap-3 border-b border-slate-200 pb-4 mb-5">
                <div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900">
                        {NANIM_CONFIG.name} — Admin Panel
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Filiallar, menyu, ish vaqti va savdo boshqaruvi
                    </p>
                </div>

                <button
                    onClick={() => supabase.auth.signOut()}
                    className="text-xs bg-rose-50 text-rose-600 border border-rose-200 px-3.5 py-2 rounded-xl font-bold hover:bg-rose-600 hover:text-white transition"
                >
                    Chiqish
                </button>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-6 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm">
                <button
                    onClick={() => setActiveTab('orders')}
                    className={`py-2.5 px-2 rounded-xl text-xs font-black transition ${activeTab === 'orders' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                >
                    📊 Tushum va Buyurtmalar
                </button>
                <button
                    onClick={() => setActiveTab('menu')}
                    className={`py-2.5 px-2 rounded-xl text-xs font-black transition ${activeTab === 'menu' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                >
                    🍔 Menyu va Taomlar
                </button>
                <button
                    onClick={() => setActiveTab('settings')}
                    className={`py-2.5 px-2 rounded-xl text-xs font-black transition ${activeTab === 'settings' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                >
                    ⏰ Ish vaqti
                </button>
            </div>

            {activeTab === 'orders' && (
                <NanimStatsTab
                    orders={orders}
                    orderItems={orderItems}
                    onUpdateOrderStatus={handleUpdateOrderStatus}
                />
            )}

            {activeTab === 'menu' && (
                <NanimMenuTab
                    categories={categories}
                    menuItems={menuItems}
                    onRefresh={fetchAllData}
                />
            )}

            {activeTab === 'settings' && (
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm max-w-lg mx-auto">
                    <h2 className="text-base font-black text-slate-900 mb-3">⏰ Filiallar ish vaqti</h2>

                    <div className="flex gap-2 mb-4">
                        {NANIM_CONFIG.branches.map((b) => (
                            <button
                                key={b.id}
                                type="button"
                                onClick={() => handleSelectSettingsBranch(b.id)}
                                className={`flex-1 py-2.5 rounded-xl text-xs font-black transition ${Number(settingsBranchId) === b.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                                    }`}
                            >
                                {b.name}
                            </button>
                        ))}
                    </div>

                    <form onSubmit={handleSaveBranchSettings} className="space-y-4">
                        <div className="flex items-center justify-between bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                            <span className="text-xs font-bold text-slate-700">Filial holati</span>
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={branchForm.is_open}
                                    onChange={(e) => setBranchForm({ ...branchForm, is_open: e.target.checked })}
                                    className="w-5 h-5 accent-slate-900"
                                />
                                <span
                                    className={`text-xs font-black ${branchForm.is_open ? 'text-emerald-600' : 'text-rose-600'
                                        }`}
                                >
                                    {branchForm.is_open ? 'Ochiq' : 'Yopiq'}
                                </span>
                            </label>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Ochilish vaqti</label>
                            <input
                                type="time"
                                value={branchForm.open_time}
                                onChange={(e) => setBranchForm({ ...branchForm, open_time: e.target.value })}
                                className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold text-slate-800"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Yopilish vaqti</label>
                            <input
                                type="time"
                                value={branchForm.close_time}
                                onChange={(e) => setBranchForm({ ...branchForm, close_time: e.target.value })}
                                className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold text-slate-800"
                            />
                        </div>

                        <button
                            type="submit"
                            className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-black py-3 rounded-xl transition"
                        >
                            Ish vaqtini saqlash
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}