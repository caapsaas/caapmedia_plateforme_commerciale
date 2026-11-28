import React from 'react';
import KpiCardSkeleton from '../ui/KpiCardSkeleton';
import ChartSkeleton from '../ui/ChartSkeleton';

const DashboardViewSkeleton: React.FC = () => (
  <div className="space-y-5">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
      {Array.from({ length: 5 }).map((_, i) => (
        <KpiCardSkeleton key={i} />
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5"><ChartSkeleton /></div>
      <div className="lg:col-span-4"><ChartSkeleton /></div>
      <div className="lg:col-span-3"><ChartSkeleton /></div>
    </div>
  </div>
);

export default DashboardViewSkeleton;
