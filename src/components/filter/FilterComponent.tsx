
import { AccountRow, CategoryRow } from '@/db';
import { DateRangePreset } from '@/store';
import { useTheme } from '@/theme';
import { Pressable, Switch, View } from 'react-native';
import { AppText, Button, Sheet } from '../ui';

interface FilterComponentInterface {
    title?: string;
    subTitle?: string
    datePreset: string;
    setDatePreset: (datePreset: DateRangePreset) => void;
    categories: CategoryRow[]
    categoryId: number | null
    setCategoryId: (categoryId: number | null) => void;
    accounts: AccountRow[]
    accountId: number | null;
    setAccountId: (accountId: number | null) => void;
    includeExcluded: boolean;
    setIncludeExcluded: (includeExcluded: boolean) => void;
    resetFilters: () => void;
    setShowFilters: (showFilters: boolean) => void;
}

export function FilterComponent({
    title = "Filter Ledger",
    subTitle = "Narrow transactions by timeframe, account, category, or exclusion",
    setShowFilters,
    datePreset,
    setDatePreset,
    categories,
    categoryId,
    setCategoryId,
    accounts,
    accountId,
    setAccountId,
    includeExcluded,
    setIncludeExcluded,
    resetFilters,
}: FilterComponentInterface) {

    const { theme } = useTheme()

    return (
        <Sheet
            visible
            onClose={() => setShowFilters(false)}
            title={title}
            subtitle={subTitle}>
            <View className="gap-4">
                <View>
                    <AppText variant="label" colorRole="secondary" className="mb-2">
                        DATE RANGE
                    </AppText>
                    <View className="flex-row flex-wrap gap-2">
                        {(
                            [
                                ['all', 'All Time'],
                                ['7d', 'Last 7 Days'],
                                ['30d', 'Last 30 Days'],
                                ['this_month', 'This Month'],
                                ['last_month', 'Last Month'],
                            ] as const
                        ).map(([key, label]) => {
                            const active = datePreset === key;
                            return (
                                <Pressable
                                    key={key}
                                    onPress={() => setDatePreset(key)}
                                    className={`rounded-xl border px-3 py-2 ${active ? 'border-accent bg-accentMuted' : 'border-border bg-elevated'
                                        }`}>
                                    <AppText
                                        variant="caption"
                                        weight="600"
                                        colorRole={active ? 'accent' : 'secondary'}>
                                        {label}
                                    </AppText>
                                </Pressable>
                            );
                        })}
                    </View>
                </View>

                <View>
                    <AppText variant="label" colorRole="secondary" className="mb-2">
                        CATEGORY
                    </AppText>
                    <View className="flex-row flex-wrap gap-2">
                        <Pressable
                            onPress={() => setCategoryId(null)}
                            className={`rounded-xl border px-3 py-2 ${categoryId === null
                                ? 'border-accent bg-accentMuted'
                                : 'border-border bg-elevated'
                                }`}>
                            <AppText
                                variant="caption"
                                weight="600"
                                colorRole={categoryId === null ? 'accent' : 'secondary'}>
                                All Categories
                            </AppText>
                        </Pressable>
                        {categories.map((cat) => {
                            const active = categoryId === cat.id;
                            return (
                                <Pressable
                                    key={cat.id}
                                    onPress={() => setCategoryId(active ? null : cat.id)}
                                    className={`rounded-xl border px-3 py-2 ${active ? 'border-accent bg-accentMuted' : 'border-border bg-elevated'
                                        }`}>
                                    <AppText
                                        variant="caption"
                                        weight="600"
                                        colorRole={active ? 'accent' : 'secondary'}>
                                        {cat.name}
                                    </AppText>
                                </Pressable>
                            );
                        })}
                    </View>
                </View>

                {accounts.length > 0 ? (
                    <View>
                        <AppText variant="label" colorRole="secondary" className="mb-2">
                            BANK / ACCOUNT
                        </AppText>
                        <View className="flex-row flex-wrap gap-2">
                            <Pressable
                                onPress={() => setAccountId(null)}
                                className={`rounded-xl border px-3 py-2 ${accountId === null
                                    ? 'border-accent bg-accentMuted'
                                    : 'border-border bg-elevated'
                                    }`}>
                                <AppText
                                    variant="caption"
                                    weight="600"
                                    colorRole={accountId === null ? 'accent' : 'secondary'}>
                                    All Accounts
                                </AppText>
                            </Pressable>
                            {accounts.map((acct) => {
                                const active = accountId === acct.id;
                                return (
                                    <Pressable
                                        key={acct.id}
                                        onPress={() => setAccountId(active ? null : acct.id)}
                                        className={`rounded-xl border px-3 py-2 ${active ? 'border-accent bg-accentMuted' : 'border-border bg-elevated'
                                            }`}>
                                        <AppText
                                            variant="caption"
                                            weight="600"
                                            colorRole={active ? 'accent' : 'secondary'}>
                                            {acct.bankName} ••{acct.last4Digits}
                                        </AppText>
                                    </Pressable>
                                );
                            })}
                        </View>
                    </View>
                ) : null}

                <View className="flex-row items-center justify-between rounded-xl border border-border bg-elevated px-3.5 py-3">
                    <AppText variant="body" weight="500">
                        Show Excluded Transactions
                    </AppText>
                    <Switch
                        value={includeExcluded}
                        onValueChange={setIncludeExcluded}
                        trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
                    />
                </View>

                <View className="mt-1 flex-row gap-2.5">
                    <Button
                        label="Reset"
                        variant="secondary"
                        onPress={resetFilters}
                        style={{ flex: 1 }}
                    />
                    <Button
                        label="Apply Filters"
                        onPress={() => setShowFilters(false)}
                        style={{ flex: 2 }}
                    />
                </View>
            </View>
        </Sheet>
    )
}