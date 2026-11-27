import * as Haptics from 'expo-haptics';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BarChart, LineChart } from 'react-native-gifted-charts';

import type { DailySpendPoint } from '@/db/queries';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { formatShortDate } from '@/utils/date';

import { AppText, Card } from './ui';

interface SpendTrendChartProps {
  points: DailySpendPoint[];
}

export function SpendTrendChart({ points }: SpendTrendChartProps) {
  const { theme } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const [chartMode, setChartMode] = useState<'area' | 'bar'>('bar');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const chartWidth = Math.max(220, windowWidth - 96);
  const count = Math.max(1, points.length);
  const slotWidth = chartWidth / count;

  const maxVal = useMemo(() => {
    const peak = Math.max(...points.map((p) => p.amount), 0);
    return peak > 0 ? Math.ceil(peak * 1.15) : 1000;
  }, [points]);

  const activePoint =
    selectedIndex !== null && points[selectedIndex] ? points[selectedIndex] : null;

  const barData = useMemo(
    () =>
      points.map((p, idx) => {
        const isSelected = selectedIndex === idx;
        return {
          value: p.amount,
          label: idx % 2 === 0 ? p.label : '',
          frontColor:
            isSelected || (selectedIndex === null && idx === points.length - 1)
              ? theme.colors.primary
              : theme.colors.primaryMuted,
          onPress: () => {
            Haptics.selectionAsync().catch(() => {});
            setSelectedIndex((prev) => (prev === idx ? null : idx));
          },
        };
      }),
    [points, selectedIndex, theme.colors.primary, theme.colors.primaryMuted]
  );

  const lineData = useMemo(
    () =>
      points.map((p, idx) => ({
        value: p.amount,
        label: idx % 3 === 0 ? p.label : '',
        dataPointColor: theme.colors.primary,
      })),
    [points, theme.colors.primary]
  );

  return (
    <Card padding="md">
      <View style={styles.header}>
        <View>
          <AppText variant="label" colorRole="secondary">
            14-DAY SPEND TREND
          </AppText>
          <AppText variant="body" weight="600" tabular style={{ marginTop: 2 }}>
            {activePoint
              ? `${formatShortDate(activePoint.dateMs)}: ${formatCurrency(activePoint.amount)}`
              : 'Tap any bar to inspect'}
          </AppText>
        </View>

        <View
          style={[
            styles.toggleWrap,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            },
          ]}>
          {(['bar', 'area'] as const).map((m) => {
            const active = chartMode === m;
            return (
              <Pressable
                key={m}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setChartMode(m);
                }}
                style={[
                  styles.toggleBtn,
                  active && { backgroundColor: theme.colors.surface },
                ]}>
                <AppText
                  variant="caption"
                  weight="600"
                  style={{
                    color: active ? theme.colors.text : theme.colors.textMuted,
                    fontSize: 11,
                  }}>
                  {m === 'bar' ? 'Bars' : 'Area'}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.chartWrap}>
        {chartMode === 'bar' ? (
          <BarChart
            data={barData}
            width={chartWidth}
            height={132}
            maxValue={maxVal}
            noOfSections={3}
            barWidth={Math.max(8, Math.min(18, slotWidth * 0.55))}
            spacing={Math.max(4, slotWidth * 0.42)}
            initialSpacing={6}
            endSpacing={6}
            barBorderTopLeftRadius={5}
            barBorderTopRightRadius={5}
            xAxisThickness={1}
            xAxisColor={theme.colors.border}
            yAxisThickness={0}
            hideYAxisText
            rulesType="dashed"
            rulesColor={theme.colors.border}
            dashWidth={3}
            dashGap={4}
            xAxisLabelTextStyle={{
              color: theme.colors.textMuted,
              fontSize: 10,
            }}
            disableScroll
            isAnimated={false}
          />
        ) : (
          <LineChart
            data={lineData}
            areaChart
            curved
            width={chartWidth}
            height={132}
            maxValue={maxVal}
            noOfSections={3}
            spacing={Math.max(12, (chartWidth - 16) / Math.max(1, count - 1))}
            initialSpacing={8}
            endSpacing={8}
            color={theme.colors.primary}
            thickness={2}
            startFillColor={theme.colors.primary}
            endFillColor={theme.colors.surface}
            startOpacity={0.28}
            endOpacity={0.02}
            hideDataPoints
            xAxisThickness={1}
            xAxisColor={theme.colors.border}
            yAxisThickness={0}
            hideYAxisText
            rulesType="dashed"
            rulesColor={theme.colors.border}
            dashWidth={3}
            dashGap={4}
            xAxisLabelTextStyle={{
              color: theme.colors.textMuted,
              fontSize: 10,
            }}
            pointerConfig={{
              pointerStripHeight: 120,
              pointerStripColor: theme.colors.borderStrong,
              pointerStripWidth: 1,
              pointerColor: theme.colors.primary,
              radius: 4,
              pointerLabelWidth: 110,
              pointerLabelHeight: 38,
              autoAdjustPointerLabelPosition: true,
              pointerLabelComponent: (items: Array<{ value: number }>) => {
                const v = items?.[0]?.value ?? 0;
                return (
                  <View
                    style={[
                      styles.tooltip,
                      {
                        backgroundColor: theme.colors.surfaceElevated,
                        borderColor: theme.colors.borderStrong,
                      },
                    ]}>
                    <AppText variant="caption" weight="600" tabular>
                      {formatCurrency(v)}
                    </AppText>
                  </View>
                );
              },
            }}
            disableScroll
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  toggleWrap: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  toggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  chartWrap: {
    alignItems: 'center',
    overflow: 'hidden',
  },
  tooltip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
});
