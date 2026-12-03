import React, { useId } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const dateLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const valueLabel = new Intl.NumberFormat();
const day = 86_400_000;

export default function Trend({ series, def }) {
  const fillId = 'care-trend-fill-' + useId().replace(/[^\w-]/g, '');
  const first = series[0].timestamp;
  const latest = series.at(-1);
  const domain = series.length === 1 ? [first - day, first + day] : [first, latest.timestamp];
  const tickCount = Math.min(5, series.length);
  const ticks = Array.from({ length: tickCount }, (_, index) =>
    series[tickCount === 1 ? 0 : Math.round(index * (series.length - 1) / (tickCount - 1))].timestamp
  );

  return (
    <div className="care-chart" role="img" aria-label={def.name + ' trend. Latest value ' + latest.value + ' ' + def.unit}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={series} margin={{ top: 14, right: 10, bottom: 1, left: 2 }}>
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.19} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.015} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 5" />
          <XAxis
            type="number" dataKey="timestamp" domain={domain} ticks={ticks} tickFormatter={(value) => dateLabel.format(value)}
            allowDataOverflow axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }}
            tickMargin={10} minTickGap={16} padding={{ left: 6, right: 6 }}
          />
          <YAxis
            width={45} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }}
            tickCount={5} domain={['auto', 'auto']} allowDecimals={false} tickFormatter={(value) => valueLabel.format(value)}
          />
          <Tooltip
            cursor={{ stroke: 'var(--line)', strokeDasharray: '3 4' }}
            contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--text)' }}
            itemStyle={{ color: 'var(--text)' }}
            labelFormatter={(value) => dateLabel.format(value)}
            formatter={(value) => [valueLabel.format(value) + ' ' + def.unit, def.name]}
          />
          <Area
            dataKey="value" stroke="var(--accent)" strokeWidth={2.8} strokeLinejoin="round" strokeLinecap="round"
            fill={'url(#' + fillId + ')'} dot={false} activeDot={{ r: 5 }} isAnimationActive={false}
          />
          <ReferenceDot x={latest.timestamp} y={latest.value} ifOverflow="visible" r={9} fill="var(--accent)" fillOpacity={0.2} stroke="none" />
          <ReferenceDot x={latest.timestamp} y={latest.value} ifOverflow="visible" r={4.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
