import React from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { ShoppingBag } from 'lucide-react';
import { useI18n } from '../i18n';

interface PurchaseChartData {
  key: string;
  purchases: number;
}

interface PurchaseChartProps {
  data: PurchaseChartData[];
}

const PurchaseChart: React.FC<PurchaseChartProps> = ({ data }) => {
  const { t, formatCurrency } = useI18n();

  if (!data || data.length === 0) {
    return (
      <div className="h-[260px] flex flex-col items-center justify-center text-center px-4">
        <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-2.5">
          <ShoppingBag className="w-5 h-5" />
        </div>
        <p className="text-xs font-medium text-slate-600">
          Aucune série temporelle d’achats sur cette période
        </p>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Les bons de commande validés apparaîtront automatiquement ici.
        </p>
      </div>
    );
  }

  const chartData = data.map((item) => ({
    ...item,
    name: item.key,
    value: item.purchases,
  }));

  return (
    <div className="w-full h-[260px] min-w-0">
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart
          data={chartData}
          margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
        >
          <defs>
            <linearGradient id="caapPurchaseArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey="name"
            stroke="#94A3B8"
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            stroke="#94A3B8"
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(val: number) => [formatCurrency(val), t('purchaseAnalysis.chartPurchasesLabel')]}
            contentStyle={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="#0284C7"
            strokeWidth={2}
            fill="url(#caapPurchaseArea)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export default PurchaseChart;
