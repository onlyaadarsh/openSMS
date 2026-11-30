import { create } from 'zustand';

export type DateRangePreset = 'all' | '7d' | '30d' | 'this_month' | 'last_month';
export type FilterType = 'all' | 'debit' | 'credit';

interface FilterStoreState {
  search: string;
  type: FilterType;
  categoryId: number | null;
  accountId: number | null;
  datePreset: DateRangePreset;
  includeExcluded: boolean;
  setSearch: (search: string) => void;
  setType: (type: FilterType) => void;
  setCategoryId: (categoryId: number | null) => void;
  setAccountId: (accountId: number | null) => void;
  setDatePreset: (datePreset: DateRangePreset) => void;
  setIncludeExcluded: (includeExcluded: boolean) => void;
  resetFilters: () => void;
}

export const useFilterStore = create<FilterStoreState>()((set) => ({
  search: '',
  type: 'all',
  categoryId: null,
  accountId: null,
  datePreset: 'this_month',
  includeExcluded: true,
  setSearch: (search) => set({ search }),
  setType: (type) => set({ type }),
  setCategoryId: (categoryId) => set({ categoryId }),
  setAccountId: (accountId) => set({ accountId }),
  setDatePreset: (datePreset) => set({ datePreset }),
  setIncludeExcluded: (includeExcluded) => set({ includeExcluded }),
  resetFilters: () =>
    set({
      search: '',
      type: 'all',
      categoryId: null,
      accountId: null,
      datePreset: 'all',
      includeExcluded: true,
    }),
}));
