import { useState } from 'react';
import { Crown, Search, X } from 'lucide-react';
import {
  GEM_SPECIES_LABELS,
  HERITAGE_ARCHETYPES,
  HeritageArchetype,
  JEWELRY_TYPES,
  JewelryParams,
  JewelryTypeId,
  METALS,
  TOTAL_COMBINATIONS,
} from '../data/jewelryRegistry';

interface CatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeType: JewelryTypeId;
  onSelectType: (typeId: JewelryTypeId) => void;
  onSelectArchetype?: (patch: Partial<JewelryParams>, label: string) => void;
}

const CATEGORY_FILTERS = ['All', 'Ring', 'Neck', 'Ear', 'Wrist', 'Formal', 'Body', 'Accessory'];

export function CatalogModal({
  isOpen,
  onClose,
  activeType,
  onSelectType,
  onSelectArchetype,
}: CatalogModalProps) {
  const [viewTab, setViewTab] = useState<'archetypes' | 'categories'>('archetypes');
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();

  const filteredCategories = JEWELRY_TYPES.filter((t) => {
    const catMatch =
      filter === 'All'
        ? true
        : filter === 'Body'
        ? ['Body', 'Foot', 'Face', 'Hair', 'Head', 'Arm', 'Ankle'].includes(t.category)
        : filter === 'Accessory'
        ? ['Accessory', 'Adornment'].includes(t.category)
        : t.category === filter;
    if (!catMatch) return false;
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.subtypes.some((s) => s.replace(/_/g, ' ').toLowerCase().includes(q))
    );
  });

  const filteredArchetypes = HERITAGE_ARCHETYPES.filter((a) => {
    const spec = JEWELRY_TYPES.find((t) => t.id === a.jewelry_type);
    const catMatch =
      filter === 'All'
        ? true
        : filter === 'Body'
        ? Boolean(spec && ['Body', 'Foot', 'Face', 'Hair', 'Head', 'Arm', 'Ankle'].includes(spec.category))
        : filter === 'Accessory'
        ? Boolean(spec && ['Accessory', 'Adornment'].includes(spec.category))
        : spec?.category === filter;
    if (!catMatch) return false;
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      a.region.toLowerCase().includes(q) ||
      a.summary.toLowerCase().includes(q) ||
      a.jewelry_type.toLowerCase().includes(q)
    );
  });

  const handlePickArchetype = (arch: HeritageArchetype) => {
    if (onSelectArchetype) {
      onSelectArchetype(arch.patch, arch.name);
    } else {
      onSelectType(arch.jewelry_type);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-5xl bg-[#11141A] border border-white/10 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 gap-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Universal Heritage & 25-Category Catalog</h2>
            <p className="text-xs text-zinc-400 mt-0.5 font-mono-nums">
              {JEWELRY_TYPES.length} categories · {HERITAGE_ARCHETYPES.length} flagship archetypes · {Object.keys(METALS).length} metals · 12 cuts · {Object.keys(GEM_SPECIES_LABELS).length} gem species · {TOTAL_COMBINATIONS.toLocaleString('en-IN')}+ combinations
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-white rounded-md"
            aria-label="Close catalog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher + Search + Category Filter Tabs */}
        <div className="px-6 py-3 border-b border-white/5 flex flex-col gap-3 bg-[#0B0D10]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-md bg-[#14171D] border border-white/10 text-xs">
              <button
                type="button"
                onClick={() => setViewTab('archetypes')}
                className={`px-3 py-1.5 rounded font-medium flex items-center gap-1.5 transition-colors ${
                  viewTab === 'archetypes' ? 'bg-[#D4AF37] text-zinc-950' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Royal & Heritage Styles ({HERITAGE_ARCHETYPES.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewTab('categories')}
                className={`px-3 py-1.5 rounded font-medium transition-colors ${
                  viewTab === 'categories' ? 'bg-[#D4AF37] text-zinc-950' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <span>All 25 Base Categories</span>
              </button>
            </div>

            <label className="relative flex-1 min-w-[220px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Maharaja, Navratna, Kundan, Kada..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#14171D] border border-white/10 rounded-md text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === cat
                    ? 'bg-[#D4AF37]/20 text-[#E5C158] border border-[#D4AF37]/40'
                    : 'text-zinc-400 hover:text-white bg-[#14171D]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-6 overflow-y-auto">
          {viewTab === 'archetypes'
            ? filteredArchetypes.map((arch) => {
                const metalSpec = arch.patch.metal ? METALS[arch.patch.metal] : undefined;
                return (
                  <button
                    key={arch.id}
                    type="button"
                    onClick={() => handlePickArchetype(arch)}
                    className="p-4 rounded-lg border border-white/10 bg-[#0B0D10] hover:border-[#D4AF37] text-left transition-colors flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#E5C158]">{arch.name}</h3>
                        <span className="text-[11px] text-zinc-400 shrink-0">{arch.region}</span>
                      </div>
                      <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
                        {arch.summary}
                      </p>
                    </div>
                    <div className="text-[11px] text-zinc-500 font-mono-nums pt-2 border-t border-white/5 flex items-center justify-between">
                      <span>{arch.jewelry_type.toUpperCase()}</span>
                      <span>{metalSpec ? metalSpec.shortLabel : '22K 916'}</span>
                    </div>
                  </button>
                );
              })
            : filteredCategories.map((item) => {
                const isActive = item.id === activeType;
                const variantCount = item.subtypes.length * Object.keys(METALS).length * 6 * 12 * Object.keys(GEM_SPECIES_LABELS).length * 7 * 30;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectType(item.id);
                      onClose();
                    }}
                    className={`p-4 rounded-lg border text-left transition-colors flex flex-col justify-between gap-3 ${
                      isActive
                        ? 'bg-[#D4AF37]/12 border-[#D4AF37] text-white'
                        : 'bg-[#0B0D10] border-white/10 text-zinc-200 hover:border-white/25'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-sm font-semibold">{item.name}</h3>
                        <span className="text-[11px] text-zinc-400">{item.category}</span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
                        {item.subtypes.map((s) => s.replace(/_/g, ' ')).join(' · ')}
                      </p>
                    </div>
                    <div className="text-[11px] text-zinc-500 font-mono-nums pt-2 border-t border-white/5 flex items-center justify-between">
                      <span>{variantCount.toLocaleString('en-IN')}+ variants</span>
                      <span>{item.priorityExports.slice(0, 3).map((e) => e.toUpperCase()).join('/')}</span>
                    </div>
                  </button>
                );
              })}
        </div>
      </div>
    </div>
  );
}
