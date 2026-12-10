import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency } from '@/lib/format';

const CHART_COLORS = [
  '#0f172a',
  '#059669',
  '#0284c7',
  '#d97706',
  '#e11d48',
  '#7c3aed',
  '#0d9488',
  '#64748b',
];

function BreakdownTooltip({ active, payload, currencyCode }) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const entry = payload[0];
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-slate-900">{entry.name}</p>
      <p className="text-slate-600">
        {formatCurrency(entry.value, currencyCode)}
      </p>
    </div>
  );
}

export default function ExpenseBreakdownChart({
  categories = [],
  currencyCode = 'LKR',
  isLoading = false,
}) {
  const chartData = categories.map((item) => ({
    id: item.category_id,
    name: item.category_name,
    value: Number(item.total_amount ?? 0),
    rawAmount: item.total_amount,
  }));

  return (
    <Card className="border-slate-200 bg-white shadow-xs">
      <CardHeader>
        <CardTitle className="text-base font-semibold text-slate-900">
          Expense Breakdown
        </CardTitle>
        <p className="text-xs text-slate-500">
          Current month spending by category
        </p>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="h-[300px] w-full animate-pulse rounded-lg bg-slate-100" />
        ) : chartData.length === 0 ? (
          <div className="flex h-[300px] items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500">
            No expenses recorded this month.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {chartData.map((entry, index) => (
                      <Cell
                        key={entry.id}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={<BreakdownTooltip currencyCode={currencyCode} />}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <ul className="max-h-36 space-y-2 overflow-y-auto pr-1 text-sm">
              {chartData.map((item, index) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="flex min-w-0 items-center gap-2 text-slate-700">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor:
                          CHART_COLORS[index % CHART_COLORS.length],
                      }}
                    />
                    <span className="truncate">{item.name}</span>
                  </span>
                  <span className="shrink-0 font-medium text-slate-900">
                    {formatCurrency(item.rawAmount, currencyCode)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
