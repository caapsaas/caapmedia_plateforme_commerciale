import React from 'react';

const ROWS_PER_STAGE = [3, 2, 2, 1, 1];

const PipelineSkeleton: React.FC = () => (
    <div className="space-y-4 motion-safe:animate-pulse" aria-hidden="true">
        <div className="flex items-center justify-between">
            <div className="h-4 w-48 rounded bg-slate-200" />
            <div className="h-9 w-40 rounded bg-slate-200" />
        </div>
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-white lg:grid lg:grid-cols-5 lg:divide-x lg:divide-[var(--border)]">
            {ROWS_PER_STAGE.map((rows, stage) => (
                <div key={stage} className={stage === 0 ? 'block' : 'hidden lg:block'}>
                    <div className="h-14 border-b border-[var(--border)] bg-slate-50" />
                    {Array.from({ length: rows }, (_, row) => (
                        <div key={row} className="space-y-2 border-b border-[var(--border)] p-3">
                            <div className="h-3 w-3/4 rounded bg-slate-200" />
                            <div className="h-3 w-1/2 rounded bg-slate-100" />
                        </div>
                    ))}
                </div>
            ))}
        </div>
    </div>
);

export default PipelineSkeleton;
