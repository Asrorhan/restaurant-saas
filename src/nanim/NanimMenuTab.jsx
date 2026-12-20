import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabase';
import { NANIM_CONFIG, formatUZS } from './config';

export default function NanimMenuTab() {
    const [categories, setCategories] = useState([]);
    const [menuItems, setMenuItems] = useState([]);
    const [loading, setLoading] = useState(true);

    const [newCategory, setNewCategory] = useState('');
    const [addingCat, setAddingCat] = useState(false);
    const [catBusyId, setCatBusyId] = useState(null);

    const [targetBranch, setTargetBranch] = useState('all');
    const [categoryId, setCategoryId] = useState('');
    const [name, setName] = useState('');
    const [price, setPrice] = useState('');
    const [prepTime, setPrepTime] = useState('5');
    const [description, setDescription] = useState('');
    const [imageFile, setImageFile] = useState(null);
    const [saving, setSaving] = useState(false);

    const [branchFilter, setBranchFilter] = useState('all');

    const fetchMenuData = useCallback(async () => {
        setLoading(true);

        const { data: catData } = await supabase
            .from('categories')
            .select('*')
            .eq('tenant_id', NANIM_CONFIG.tenantId)
            .order('id', { ascending: true });

        const cats = catData || [];
        setCategories(cats);
        if (cats.length > 0) {
            setCategoryId((prev) =>
                prev && cats.some((c) => String(c.id) === String(prev))
                    ? prev
                    : String(cats[0].id)
            );
        } else {
            setCategoryId('');
        }

        const { data: itemsData } = await supabase
            .from('menu_items')
            .select('*')
            .eq('tenant_id', NANIM_CONFIG.tenantId)
            .order('created_at', { ascending: true })
            .order('branch_id', { ascending: true })

        setMenuItems(itemsData || []);
        setLoading(false);
    }, []);

    useEffect(() => {
        fetchMenuData();
    }, [fetchMenuData]);

    const handleAddCategory = async (e) => {
        e.preventDefault();
        if (!newCategory.trim()) return;

        setAddingCat(true);
        try {
            const { data, error } = await supabase
                .from('categories')
                .insert({
                    tenant_id: NANIM_CONFIG.tenantId,
                    name: newCategory.trim(),
                })
                .select()
                .single();

            if (error) throw error;

            setNewCategory('');
            if (data?.id) setCategoryId(String(data.id));
            await fetchMenuData();
        } catch (err) {
            alert('Xatolik: ' + err.message);
        } finally {
            setAddingCat(false);
        }
    };

    const handleRenameCategory = async (cat) => {
        const nextName = prompt(`"${cat.name}" bo‘limi uchun yangi nom:`, cat.name);
        if (nextName === null) return;
        const trimmed = nextName.trim();
        if (!trimmed || trimmed === cat.name) return;

        setCatBusyId(cat.id);
        try {
            const { error } = await supabase
                .from('categories')
                .update({ name: trimmed })
                .eq('id', cat.id)
                .eq('tenant_id', NANIM_CONFIG.tenantId);

            if (error) throw error;
            await fetchMenuData();
        } catch (err) {
            alert('Xatolik: ' + err.message);
        } finally {
            setCatBusyId(null);
        }
    };

    const handleDeleteCategory = async (cat) => {
        const linkedItems = menuItems.filter(
            (item) => String(item.category_id) === String(cat.id)
        );

        if (linkedItems.length > 0) {
            alert(
                `"${cat.name}" bo‘limida ${linkedItems.length} ta taom bor. Avval ularni o‘chiring yoki boshqa bo‘limga o‘tkazing.`
            );
            return;
        }

        if (!confirm(`"${cat.name}" bo‘limini o‘chirasizmi?`)) return;

        setCatBusyId(cat.id);
        try {
            const { error } = await supabase
                .from('categories')
                .delete()
                .eq('id', cat.id)
                .eq('tenant_id', NANIM_CONFIG.tenantId);

            if (error) throw error;
            await fetchMenuData();
        } catch (err) {
            alert('Xatolik: ' + err.message);
        } finally {
            setCatBusyId(null);
        }
    };

    const handleAddItem = async (e) => {
        e.preventDefault();
        if (!name.trim() || !price || !categoryId) {
            alert('Taom nomi, narxi va bo‘limini kiriting!');
            return;
        }

        setSaving(true);
        try {
            let imageUrl = null;
            if (imageFile) {
                const ext = imageFile.name.split('.').pop();
                const fileName = `nanim/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
                const { error: uploadErr } = await supabase.storage
                    .from('menu-images')
                    .upload(fileName, imageFile);

                if (uploadErr) throw uploadErr;

                const { data: pub } = supabase.storage.from('menu-images').getPublicUrl(fileName);
                imageUrl = pub?.publicUrl || null;
            }

            const targetBranchIds =
                targetBranch === 'all'
                    ? NANIM_CONFIG.branches.map((b) => b.id)
                    : [Number(targetBranch)];

            const rowsToInsert = targetBranchIds.map((bId) => ({
                tenant_id: NANIM_CONFIG.tenantId,
                branch_id: bId,
                category_id: categoryId,
                name: name.trim(),
                price: Number(price),
                prep_time: Number(prepTime) || 5,
                description: description.trim() || null,
                image_url: imageUrl,
                is_available: true,
            }));

            const { error } = await supabase.from('menu_items').insert(rowsToInsert);
            if (error) throw error;

            setName('');
            setPrice('');
            setDescription('');
            setImageFile(null);
            const fileInput = document.getElementById('nanim-item-image-input');
            if (fileInput) fileInput.value = '';

            await fetchMenuData();
        } catch (err) {
            alert('Xatolik: ' + err.message);
        } finally {
            setSaving(false);
        }
    };

    const toggleAvailability = async (item) => {
        const { error } = await supabase
            .from('menu_items')
            .update({ is_available: !item.is_available })
            .eq('id', item.id);

        if (!error) fetchMenuData();
    };

    const handleEditPrice = async (item) => {
        const nextPrice = prompt(`"${item.name}" uchun yangi narx (so‘m):`, String(item.price));
        if (nextPrice === null) return;
        const numericPrice = Number(nextPrice);
        if (!numericPrice || numericPrice <= 0) {
            alert('To‘g‘ri narx kiriting!');
            return;
        }

        const { error } = await supabase
            .from('menu_items')
            .update({ price: numericPrice })
            .eq('id', item.id);

        if (!error) fetchMenuData();
    };

    const handleDeleteItem = async (item) => {
        if (!confirm(`"${item.name}" taomini o‘chirasizmi?`)) return;
        const { error } = await supabase.from('menu_items').delete().eq('id', item.id);
        if (!error) fetchMenuData();
    };

    const visibleItems = menuItems.filter((item) => {
        if (branchFilter === 'all') return true;
        return item.branch_id === null || Number(item.branch_id) === Number(branchFilter);
    });

    const getBranchBadge = (bId) => {
        if (bId === null || bId === undefined) return 'Umumiy';
        const found = NANIM_CONFIG.branches.find((b) => Number(b.id) === Number(bId));
        return found ? found.name : `Filial #${bId}`;
    };

    const getCategoryName = (cId) => {
        const found = categories.find((c) => String(c.id) === String(cId));
        return found ? found.name : 'Bo‘limsiz';
    };

    return (
        <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm">
                <h2 className="text-sm font-black text-slate-900 mb-3">
                    📁 Bo‘lim (Kategoriya) qo‘shish va boshqarish
                </h2>
                <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-2.5">
                    <input
                        type="text"
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                        placeholder="Masalan: Lavashlar, Burgerlar, Ichimliklar..."
                        className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-slate-900"
                    />
                    <button
                        type="submit"
                        disabled={addingCat}
                        className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                    >
                        {addingCat ? 'Qo‘shilmoqda...' : '+ Qo‘shish'}
                    </button>
                </form>

                {categories.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-slate-100">
                        {categories.map((cat) => {
                            const count = menuItems.filter(
                                (item) => String(item.category_id) === String(cat.id)
                            ).length;
                            const busy = catBusyId === cat.id;

                            return (
                                <div
                                    key={cat.id}
                                    className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5"
                                >
                                    <span className="text-xs font-bold text-slate-800">
                                        {cat.name}{' '}
                                        <span className="text-slate-400 font-semibold">({count})</span>
                                    </span>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleRenameCategory(cat)}
                                        className="text-[11px] font-bold text-slate-600 hover:text-slate-900 cursor-pointer disabled:opacity-40"
                                    >
                                        ✏️
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleDeleteCategory(cat)}
                                        className="text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer disabled:opacity-40"
                                    >
                                        ✕
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm">
                <h2 className="text-sm font-black text-slate-900 mb-4">➕ Yangi taom qo‘shish</h2>

                <form onSubmit={handleAddItem} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Qaysi filialga?</label>
                            <select
                                value={targetBranch}
                                onChange={(e) => setTargetBranch(e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                            >
                                <option value="all">Ikkala filialga</option>
                                {NANIM_CONFIG.branches.map((b) => (
                                    <option key={b.id} value={String(b.id)}>
                                        Faqat {b.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Bo‘lim</label>
                            <select
                                value={categoryId}
                                onChange={(e) => setCategoryId(e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                            >
                                {categories.length === 0 ? (
                                    <option value="">Avval bo‘lim qo‘shing</option>
                                ) : (
                                    categories.map((c) => (
                                        <option key={c.id} value={String(c.id)}>
                                            {c.name}
                                        </option>
                                    ))
                                )}
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Taom nomi</label>
                            <input
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="Masalan: Tandir lavash"
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Narxi (so‘m)</label>
                            <input
                                type="number"
                                value={price}
                                onChange={(e) => setPrice(e.target.value)}
                                placeholder="32000"
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">
                                Tayyorlanish vaqti (daq)
                            </label>
                            <input
                                type="number"
                                value={prepTime}
                                onChange={(e) => setPrepTime(e.target.value)}
                                placeholder="5"
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">Tavsifi (tarkibi)</label>
                        <input
                            type="text"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Mol go‘shti, pomidor, bodring, maxsus sous..."
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">Taom rasmi</label>
                        <input
                            id="nanim-item-image-input"
                            type="file"
                            accept="image/*"
                            onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                            className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-slate-900 file:text-white hover:file:bg-slate-800 cursor-pointer"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-black transition cursor-pointer"
                    >
                        {saving ? 'Saqlanmoqda...' : 'Taomni menyuga qo‘shish'}
                    </button>
                </form>
            </div>

            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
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
                                type="button"
                                onClick={() => setBranchFilter(f.id)}
                                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${branchFilter === f.id
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                </div>

                {loading ? (
                    <div className="text-center py-8 text-xs text-slate-400">Yuklanmoqda...</div>
                ) : visibleItems.length === 0 ? (
                    <div className="text-center py-8 text-xs text-slate-400">
                        Bu filtr bo‘yicha taom topilmadi.
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {visibleItems.map((item) => (
                            <div
                                key={item.id}
                                className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${item.is_available
                                    ? 'bg-slate-50 border-slate-200'
                                    : 'bg-rose-50/50 border-rose-200 opacity-75'
                                    }`}
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    {item.image_url ? (
                                        <img
                                            src={item.image_url}
                                            alt={item.name}
                                            className="w-12 h-12 rounded-xl object-cover shrink-0 bg-slate-200"
                                        />
                                    ) : (
                                        <div className="w-12 h-12 rounded-xl bg-slate-200 flex items-center justify-center text-lg shrink-0">
                                            🍔
                                        </div>
                                    )}

                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-[10px] font-black px-2 py-0.5 rounded bg-slate-900 text-white">
                                                {getBranchBadge(item.branch_id)}
                                            </span>
                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                                                {getCategoryName(item.category_id)}
                                            </span>
                                        </div>

                                        <div className="text-sm font-black text-slate-900 truncate mt-1">
                                            {item.name}
                                        </div>

                                        <div className="text-xs font-bold text-emerald-700">
                                            {formatUZS(item.price)} • {item.prep_time || 5} daq
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-col gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => toggleAvailability(item)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${item.is_available
                                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                            : 'bg-rose-600 text-white hover:bg-rose-500'
                                            }`}
                                    >
                                        {item.is_available ? 'Mavjud' : 'Tugadi'}
                                    </button>

                                    <div className="flex gap-1">
                                        <button
                                            type="button"
                                            onClick={() => handleEditPrice(item)}
                                            className="flex-1 px-2 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[10px] font-bold cursor-pointer"
                                        >
                                            Narx
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteItem(item)}
                                            className="px-2 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 text-[10px] font-bold cursor-pointer"
                                        >
                                            ✕
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}