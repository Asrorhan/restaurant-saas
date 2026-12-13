import React, { useState } from 'react';
import { supabase } from '../supabase';
import { NANIM_CONFIG, formatUZS } from './config';

export default function NanimMenuTab({ categories, menuItems, onRefresh }) {
    const [newCategoryName, setNewCategoryName] = useState('');
    const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
    const [targetBranch, setTargetBranch] = useState('all'); // 'all' | '3' | '4'
    const [name, setName] = useState('');
    const [price, setPrice] = useState('');
    const [prepTime, setPrepTime] = useState('5');
    const [description, setDescription] = useState('');
    const [imageFile, setImageFile] = useState(null);
    const [uploading, setUploading] = useState(false);

    const [branchFilter, setBranchFilter] = useState('all');
    const [editingItemId, setEditingItemId] = useState(null);
    const [newPrice, setNewPrice] = useState('');

    const activeCategoryId = categoryId || categories[0]?.id || '';

    const handleAddCategory = async (e) => {
        e.preventDefault();
        if (!newCategoryName.trim()) return;

        const { data, error } = await supabase
            .from('categories')
            .insert([
                {
                    tenant_id: NANIM_CONFIG.tenantId,
                    name: newCategoryName.trim(),
                    sort_order: categories.length + 1,
                },
            ])
            .select()
            .single();

        if (error) {
            alert('Xatolik: ' + error.message);
        } else if (data) {
            setCategoryId(data.id);
            setNewCategoryName('');
            onRefresh();
        }
    };

    const handleAddItem = async (e) => {
        e.preventDefault();
        if (!name.trim() || !price || !activeCategoryId) {
            return alert('Taom nomi, narxi va bo‘limini kiriting!');
        }

        setUploading(true);
        let imageUrl = null;

        if (imageFile) {
            const fileExt = imageFile.name.split('.').pop();
            const filePath = `items/nanim_${Date.now()}.${fileExt}`;

            const { error: uploadError } = await supabase.storage
                .from('menu-images')
                .upload(filePath, imageFile);

            if (uploadError) {
                alert('Rasm yuklashda xatolik: ' + uploadError.message);
                setUploading(false);
                return;
            }

            const { data: publicUrlData } = supabase.storage
                .from('menu-images')
                .getPublicUrl(filePath);
            imageUrl = publicUrlData.publicUrl;
        }

        const branchValue = targetBranch === 'all' ? null : Number(targetBranch);

        const { error } = await supabase.from('menu_items').insert([
            {
                tenant_id: NANIM_CONFIG.tenantId,
                category_id: activeCategoryId,
                branch_id: branchValue,
                name: name.trim(),
                description: description.trim(),
                price: Number(price),
                prep_time_minutes: Number(prepTime) || 5,
                image_url: imageUrl,
                is_available: true,
            },
        ]);

        setUploading(false);

        if (error) {
            alert('Xatolik: ' + error.message);
        } else {
            setName('');
            setPrice('');
            setPrepTime('5');
            setDescription('');
            setImageFile(null);
            alert('Taom muvaffaqiyatli qo‘shildi!');
            onRefresh();
        }
    };

    const toggleAvailability = async (item) => {
        await supabase
            .from('menu_items')
            .update({ is_available: !item.is_available })
            .eq('id', item.id);
        onRefresh();
    };

    const handleUpdatePrice = async (itemId) => {
        if (!newPrice || isNaN(newPrice)) return alert('To‘g‘ri narx kiriting');
        await supabase.from('menu_items').update({ price: Number(newPrice) }).eq('id', itemId);
        setEditingItemId(null);
        setNewPrice('');
        onRefresh();
    };

    const handleDeleteItem = async (itemId) => {
        if (!window.confirm('Ushbu taomni o‘chirishni tasdiqlaysizmi?')) return;
        await supabase.from('menu_items').delete().eq('id', itemId);
        onRefresh();
    };

    const visibleItems = menuItems.filter((item) => {
        if (branchFilter === 'all') return true;
        return Number(item.branch_id) === Number(branchFilter);
    });

    return (
        <div className="space-y-6">
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
                <h2 className="text-sm font-black text-slate-900 mb-3">📂 Bo‘lim (Kategoriya) qo‘shish</h2>
                <form onSubmit={handleAddCategory} className="flex gap-2">
                    <input
                        type="text"
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        placeholder="Masalan: Lavashlar, Burgerlar, Ichimliklar..."
                        className="flex-1 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800"
                    />
                    <button
                        type="submit"
                        className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl"
                    >
                        + Qo‘shish
                    </button>
                </form>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
                <h2 className="text-sm font-black text-slate-900 mb-4">➕ Yangi taom qo‘shish</h2>
                <form onSubmit={handleAddItem} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">Qaysi filialga?</label>
                            <select
                                value={targetBranch}
                                onChange={(e) => setTargetBranch(e.target.value)}
                                className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold text-slate-800 bg-white"
                            >
                                <option value="all">Ikkala filialga (Umumiy)</option>
                                {NANIM_CONFIG.branches.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        Faqat {b.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">Bo‘lim</label>
                            <select
                                value={activeCategoryId}
                                onChange={(e) => setCategoryId(e.target.value)}
                                className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold text-slate-800 bg-white"
                            >
                                {categories.length === 0 && <option value="">Avval bo‘lim qo‘shing</option>}
                                {categories.map((cat) => (
                                    <option key={cat.id} value={cat.id}>
                                        {cat.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">Taom nomi</label>
                            <input
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="Masalan: Tandir lavash"
                                className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold text-slate-800"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">Narxi (so‘m)</label>
                            <input
                                type="number"
                                value={price}
                                onChange={(e) => setPrice(e.target.value)}
                                placeholder="32000"
                                className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold text-slate-800"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                Tayyorlanish vaqti (daq)
                            </label>
                            <input
                                type="number"
                                value={prepTime}
                                onChange={(e) => setPrepTime(e.target.value)}
                                placeholder="7"
                                className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold text-slate-800"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">Tavsifi (tarkibi)</label>
                        <input
                            type="text"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Mol go‘shti, pomidor, bodring, maxsus sous..."
                            className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-medium text-slate-800"
                        />
                    </div>

                    <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">Taom rasmi</label>
                        <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                            className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-slate-100 file:text-slate-700"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={uploading}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white text-xs font-black py-3 rounded-xl"
                    >
                        {uploading ? 'Yuklanmoqda...' : 'Taomni menyuga qo‘shish'}
                    </button>
                </form>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h2 className="text-sm font-black text-slate-900">
                        Mavjud taomlar ({visibleItems.length})
                    </h2>
                    <div className="flex flex-wrap gap-1.5">
                        {[
                            { id: 'all', label: 'Barchasi' },
                            ...NANIM_CONFIG.branches.map((b) => ({ id: String(b.id), label: b.name })),
                        ].map((f) => (
                            <button
                                key={f.id}
                                onClick={() => setBranchFilter(f.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${branchFilter === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                                    }`}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="space-y-3">
                    {visibleItems.map((item) => {
                        const branchBadge =
                            item.branch_id === null
                                ? 'Ikkala filial'
                                : NANIM_CONFIG.branches.find((b) => b.id === Number(item.branch_id))?.name ||
                                `Filial #${item.branch_id}`;

                        return (
                            <div
                                key={item.id}
                                className="p-3.5 rounded-2xl border border-slate-200 flex flex-wrap justify-between items-center gap-3"
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    {item.image_url ? (
                                        <img
                                            src={item.image_url}
                                            alt={item.name}
                                            className="w-12 h-12 object-cover rounded-xl border border-slate-100 flex-shrink-0"
                                        />
                                    ) : (
                                        <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center text-lg flex-shrink-0">
                                            🍔
                                        </div>
                                    )}

                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h3 className="font-bold text-slate-900 text-sm">{item.name}</h3>
                                            <span className="text-[10px] bg-sky-50 text-sky-700 border border-sky-200 px-2 py-0.5 rounded-md font-bold">
                                                {branchBadge}
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-slate-400 truncate">
                                            ~{item.prep_time_minutes || 5} daq • {item.description || 'Tavsif yo‘q'}
                                        </p>

                                        {editingItemId === item.id ? (
                                            <div className="flex items-center gap-1.5 mt-1.5">
                                                <input
                                                    type="number"
                                                    value={newPrice}
                                                    onChange={(e) => setNewPrice(e.target.value)}
                                                    className="w-28 border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold"
                                                />
                                                <button
                                                    onClick={() => handleUpdatePrice(item.id)}
                                                    className="bg-emerald-600 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg"
                                                >
                                                    Saqlash
                                                </button>
                                                <button
                                                    onClick={() => setEditingItemId(null)}
                                                    className="bg-slate-200 text-slate-700 text-[11px] font-bold px-2 py-1 rounded-lg"
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-2 mt-1">
                                                <span className="text-xs font-black text-slate-900">
                                                    {formatUZS(item.price)}
                                                </span>
                                                <button
                                                    onClick={() => {
                                                        setEditingItemId(item.id);
                                                        setNewPrice(String(item.price));
                                                    }}
                                                    className="text-[11px] text-sky-600 font-bold underline"
                                                >
                                                    Narxni o‘zgartirish
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => toggleAvailability(item)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold ${item.is_available
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                                            }`}
                                    >
                                        {item.is_available ? 'Mavjud' : 'Tugagan'}
                                    </button>
                                    <button
                                        onClick={() => handleDeleteItem(item.id)}
                                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-rose-600 hover:text-white text-slate-600"
                                    >
                                        🗑️
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}