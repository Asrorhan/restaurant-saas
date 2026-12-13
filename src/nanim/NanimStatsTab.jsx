import React, { useState } from 'react';
import Workbook from 'exceljs';
import { NANIM_CONFIG, formatUZS } from './config';

function analyzeSalesData(orders, items) {
    const totalRevenue = orders.reduce((sum, o) => sum + Number(o.total_price || 0), 0);
    const totalOrders = orders.length;

    const hourCounts = {};
    orders.forEach((o) => {
        if (!o.created_at) return;
        const hour = new Date(o.created_at).getHours();
        hourCounts[hour] = (hourCounts[hour] || 0) + 1;
    });

    let peakHour = null;
    let peakCount = 0;
    Object.entries(hourCounts).forEach(([hour, count]) => {
        if (count > peakCount) {
            peakCount = count;
            peakHour = Number(hour);
        }
    });

    const itemSales = {};
    items.forEach((it) => {
        const name = it.item_name || 'Noma’lum taom';
        itemSales[name] = (itemSales[name] || 0) + Number(it.quantity || 1);
    });

    const topItems = Object.entries(itemSales)
        .map(([name, qty]) => ({ name, qty }))
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 5);

    const peakLabel =
        peakHour !== null
            ? `${String(peakHour).padStart(2, '0')}:00 – ${String(peakHour + 1).padStart(2, '0')}:00`
            : 'Ma’lumot yo‘q';

    const topSummary =
        topItems.length > 0
            ? topItems.map((t, idx) => `${idx + 1}) ${t.name} (${t.qty} dona)`).join(', ')
            : 'Hali sotuvlar yo‘q';

    const summaryText =
        totalOrders === 0
            ? 'Tanlangan davr va filial bo‘yicha hali buyurtmalar tushmagan.'
            : `Savdo ${peakLabel} oralig‘ida pikga chiqdi (${peakCount} ta buyurtma). Jami ${totalOrders} ta buyurtma, umumiy tushum ${formatUZS(totalRevenue)}. Eng ko‘p sotilganlar: ${topSummary}. Tavsiya: pik vaqtdan 30 daqiqa oldin asosiy taomlar tayyorlovini ko‘paytiring.`;

    return { totalRevenue, totalOrders, peakLabel, peakCount, topItems, summaryText };
}

export default function NanimStatsTab({ orders = [], orderItems = [], onUpdateOrderStatus }) {
    const [selectedBranch, setSelectedBranch] = useState('all'); // 'all' | 3 | 4
    const [dateFilter, setDateFilter] = useState('today'); // 'today' | 'week' | 'month' | 'all'
    const [question, setQuestion] = useState('');
    const [aiAnswer, setAiAnswer] = useState('');
    const [askingAi, setAskingAi] = useState(false);

    const safeOrders = Array.isArray(orders) ? orders : [];
    const safeOrderItems = Array.isArray(orderItems) ? orderItems : [];

    const filteredOrders = safeOrders.filter((order) => {
        if (!order) return false;
        if (selectedBranch !== 'all' && Number(order.branch_id) !== Number(selectedBranch)) {
            return false;
        }
        if (dateFilter === 'all') return true;

        const orderDate = new Date(order.created_at);
        const now = new Date();

        if (dateFilter === 'today') return orderDate.toDateString() === now.toDateString();
        if (dateFilter === 'week') {
            const weekAgo = new Date();
            weekAgo.setDate(now.getDate() - 7);
            return orderDate >= weekAgo;
        }
        if (dateFilter === 'month') {
            return orderDate.getMonth() === now.getMonth() && orderDate.getFullYear() === now.getFullYear();
        }
        return true;
    });

    const filteredOrderIds = new Set(filteredOrders.map((o) => o.id));
    const filteredItems = safeOrderItems.filter((it) => it && filteredOrderIds.has(it.order_id));
    const analytics = analyzeSalesData(filteredOrders, filteredItems);

    const exportToExcel = async () => {
        const workbook = new Workbook.Workbook();
        const worksheet = workbook.addWorksheet('Hisobot');
        worksheet.columns = [
            { header: 'Buyurtma ID', key: 'id', width: 18 },
            { header: 'Filial', key: 'branch', width: 14 },
            { header: 'Stol #', key: 'table', width: 10 },
            { header: 'Summa (so‘m)', key: 'price', width: 18 },
            { header: 'Holati', key: 'status', width: 15 },
            { header: 'Sana', key: 'date', width: 22 },
        ];

        filteredOrders.forEach((o) => {
            const bName = NANIM_CONFIG.branches.find((b) => b.id === Number(o.branch_id))?.name || '-';
            worksheet.addRow({
                id: o.id,
                branch: bName,
                table: `${o.table_number}-stol`,
                price: Number(o.total_price || 0),
                status: o.status,
                date: new Date(o.created_at).toLocaleString('uz-UZ'),
            });
        });

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        const url = window.URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `NANIM_FOOD_${dateFilter}_${new Date().toISOString().slice(0, 10)}.xlsx`;
        anchor.click();
        window.URL.revokeObjectURL(url);
    };

    const handleAskAi = async (e) => {
        e.preventDefault();
        if (!question.trim()) return;

        setAskingAi(true);
        setAiAnswer('');

        const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
        if (!apiKey) {
            setAiAnswer(
                `${analytics.summaryText} (Eslatma: erkin savol-javob uchun .env faylga VITE_GEMINI_API_KEY qo‘shing).`
            );
            setAskingAi(false);
            return;
        }

        try {
            const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [
                            {
                                parts: [
                                    {
                                        text: `Sen NANIM FOOD kafesi egasi uchun o'zbek tilidagi savdo tahlilchisan. Qat'iy qoida: faqat kafe savdosi, tushum, taomlar va pik vaqtlar haqidagi savollarga qisqa javob ber. Agar savol mavzudan tashqari yoki tushunarsiz bo'lsa, faqat "Men faqat NANIM FOOD savdosi, tushumi va taomlari bo'yicha savollarga javob bera olaman" deb yoz. Ma'lumotlar: Jami tushum ${formatUZS(
                                            analytics.totalRevenue
                                        )}, buyurtmalar ${analytics.totalOrders} ta, pik vaqt ${analytics.peakLabel
                                            }, top taomlar: ${JSON.stringify(analytics.topItems)}. Savol: ${question.trim()}`,
                                    },
                                ],
                            },
                        ],
                    }),
                }
            );

            const data = await response.json();
            setAiAnswer(data?.candidates?.[0]?.content?.parts?.[0]?.text || analytics.summaryText);
        } catch {
            setAiAnswer(analytics.summaryText);
        } finally {
            setAskingAi(false);
        }
    };

    return (
        <div className="space-y-5">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            onClick={() => setSelectedBranch('all')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${selectedBranch === 'all' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                                }`}
                        >
                            Barcha filiallar
                        </button>
                        {NANIM_CONFIG.branches.map((b) => (
                            <button
                                key={b.id}
                                onClick={() => setSelectedBranch(b.id)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${Number(selectedBranch) === b.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                                    }`}
                            >
                                {b.name}
                            </button>
                        ))}
                    </div>

                    <button
                        onClick={exportToExcel}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition"
                    >
                        📥 Excel hisobot
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400 mr-1">Davr:</span>
                    {[
                        { key: 'today', label: 'Bugun' },
                        { key: 'week', label: '7 kun' },
                        { key: 'month', label: 'Shu oy' },
                        { key: 'all', label: 'Barchasi' },
                    ].map((f) => (
                        <button
                            key={f.key}
                            onClick={() => setDateFilter(f.key)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${dateFilter === f.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                                }`}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold text-slate-400 block">Jami tushum</span>
                    <span className="text-base sm:text-lg font-black text-emerald-600 mt-1 block">
                        {formatUZS(analytics.totalRevenue)}
                    </span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold text-slate-400 block">Buyurtmalar</span>
                    <span className="text-base sm:text-lg font-black text-slate-900 mt-1 block">
                        {analytics.totalOrders} ta
                    </span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold text-slate-400 block">Pik soat</span>
                    <span className="text-sm sm:text-base font-black text-amber-600 mt-1 block">
                        {analytics.peakLabel}
                    </span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                    <span className="text-[11px] font-bold text-slate-400 block">Eng ko‘p sotilgan</span>
                    <span className="text-xs sm:text-sm font-black text-slate-800 mt-1 block truncate">
                        {analytics.topItems[0]?.name || '—'}
                    </span>
                </div>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-emerald-200 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                    <h2 className="text-sm font-black text-slate-900">🤖 AI Savdo Tahlilchisi</h2>
                    <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-md">
                        Jonli xulosa
                    </span>
                </div>
                <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100 leading-relaxed">
                    {analytics.summaryText}
                </p>

                <form onSubmit={handleAskAi} className="mt-3 flex flex-col sm:flex-row gap-2">
                    <input
                        type="text"
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="Savol bering (masalan: qaysi taom ko‘p ketyapti?)"
                        className="flex-1 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-900"
                    />
                    <button
                        type="submit"
                        disabled={askingAi}
                        className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition"
                    >
                        {askingAi ? 'Tahlil...' : 'AI’dan so‘rash'}
                    </button>
                </form>

                {aiAnswer && (
                    <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
                        {aiAnswer}
                    </div>
                )}
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
                <h2 className="text-sm font-black text-slate-900 mb-3">
                    Buyurtmalar ro‘yxati ({filteredOrders.length})
                </h2>
                {filteredOrders.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">Buyurtmalar topilmadi.</p>
                ) : (
                    <div className="space-y-2.5">
                        {filteredOrders.map((ord) => {
                            const bName =
                                NANIM_CONFIG.branches.find((b) => b.id === Number(ord.branch_id))?.name ||
                                `Filial #${ord.branch_id}`;
                            return (
                                <div
                                    key={ord.id}
                                    className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3"
                                >
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-black text-slate-900">{ord.table_number}-stol</span>
                                            <span className="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-bold">
                                                {bName}
                                            </span>
                                        </div>
                                        <span className="text-[11px] text-slate-400 block mt-0.5">
                                            {new Date(ord.created_at).toLocaleString('uz-UZ')} •{' '}
                                            <strong className="text-slate-800">{formatUZS(ord.total_price)}</strong>
                                        </span>
                                    </div>

                                    <select
                                        value={ord.status}
                                        onChange={(e) => onUpdateOrderStatus(ord.id, e.target.value)}
                                        className="border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-50"
                                    >
                                        <option value="new">Yangi</option>
                                        <option value="preparing">Tayyorlanmoqda</option>
                                        <option value="ready">Tayyor</option>
                                        <option value="completed">Yopilgan (To‘landi)</option>
                                        <option value="cancelled">Bekor qilingan</option>
                                    </select>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}