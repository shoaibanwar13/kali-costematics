"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { adminFetch, compactMoney, money, useAdminQuery } from "../lib/adminApi";
import type { AdminPageProps } from "../ui/AdminApp";
import { Card, DataTable, EmptyState, ErrorBanner, Grid, Loading, PageHeader, StatTile } from "../ui/kit";

type Point = { date: string; revenue: number; orders: number };
type Dashboard = {
  days: number;
  kpis: {
    net_revenue: number; net_revenue_delta: number | null; orders: number; orders_delta: number | null; average_order: number;
    average_order_delta: number | null; refunded: number; discounts: number; units: number; new_customers: number;
  };
  series: Point[];
  top_products: { product_id: number; name: string; units: number; revenue: number }[];
  low_stock: { variant_id: number; product_id: number; product: string; variant: string | null; sku: string; stock: number }[];
  queues: { to_fulfil: number; pending_reviews: number; open_returns: number; new_messages: number; subscribers: number };
  top_codes: { code: string; uses: number; discount: number }[];
  funnel: { step: string; visitors: number; rate_from_previous: number | null }[];
};

const RANGES = [7, 30, 90] as const;
const STEP_LABELS: Record<string, string> = { product_view: "Viewed a product", add_to_cart: "Added to bag", begin_checkout: "Started checkout", purchase: "Purchased" };

function niceMax(value: number): number {
  if (value <= 0) return 100;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const steps = [1, 2, 2.5, 5, 10];
  return (steps.find((step) => step * magnitude >= value) ?? 10) * magnitude;
}

const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Single-series revenue line: 2px plum stroke, faint area, recessive grid, crosshair tooltip. */
function RevenueChart({ series }: { series: Point[] }) {
  const [active, setActive] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const W = 720, H = 240, left = 52, right = 12, top = 12, bottom = 28;
  const max = niceMax(Math.max(...series.map((p) => p.revenue), 0));
  const x = (index: number) => left + (series.length <= 1 ? 0 : (index / (series.length - 1)) * (W - left - right));
  const y = (value: number) => top + (1 - value / max) * (H - top - bottom);
  const line = series.map((p, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(p.revenue).toFixed(1)}`).join(" ");
  const area = `${line} L${x(series.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const labelEvery = Math.max(1, Math.ceil(series.length / 6));

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const px = ((event.clientX - box.left) / box.width) * W;
    const index = Math.round(((px - left) / (W - left - right)) * (series.length - 1));
    setActive(Math.min(series.length - 1, Math.max(0, index)));
  };
  const keys = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      setActive((current) => {
        const start = current ?? series.length - 1;
        return Math.min(series.length - 1, Math.max(0, start + (event.key === "ArrowRight" ? 1 : -1)));
      });
    }
    if (event.key === "Escape") setActive(null);
  };
  const point = active !== null ? series[active] : null;

  return (
    <div className="adm-chart">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Daily revenue, ${shortDate(series[0].date)} to ${shortDate(series[series.length - 1].date)}. Use arrow keys to read each day.`}
        tabIndex={0}
        onPointerMove={pick}
        onPointerLeave={() => setActive(null)}
        onKeyDown={keys}
        onBlur={() => setActive(null)}
      >
        <g className="grid">
          {ticks.map((tick) => (
            <line key={tick} x1={left} x2={W - right} y1={y(tick)} y2={y(tick)} />
          ))}
        </g>
        <g className="axis">
          {ticks.map((tick) => (
            <text key={tick} x={left - 8} y={y(tick) + 4} textAnchor="end">
              {compactMoney(tick)}
            </text>
          ))}
          {series.map((p, index) =>
            index % labelEvery === 0 || index === series.length - 1 ? (
              <text key={p.date} x={x(index)} y={H - 8} textAnchor={index === 0 ? "start" : index === series.length - 1 ? "end" : "middle"}>
                {shortDate(p.date)}
              </text>
            ) : null,
          )}
        </g>
        <path d={area} fill="var(--plum)" opacity="0.08" />
        <path d={line} fill="none" stroke="var(--plum)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {point && active !== null && (
          <g aria-hidden="true">
            <line x1={x(active)} x2={x(active)} y1={top} y2={H - bottom} stroke="var(--ink)" strokeOpacity="0.35" strokeDasharray="3 3" />
            <circle cx={x(active)} cy={y(point.revenue)} r="5" fill="var(--plum)" stroke="#fff" strokeWidth="2" />
          </g>
        )}
      </svg>
      {point && active !== null && (
        <div className="adm-chart-tip" style={{ left: `${(x(active) / W) * 100}%`, top: `${(y(point.revenue) / H) * 100}%` }} role="status">
          {shortDate(point.date)}
          <br />
          <strong>{money(point.revenue)}</strong> · {point.orders} order{point.orders === 1 ? "" : "s"}
        </div>
      )}
      <details className="adm-chart-table">
        <summary className="adm-muted" style={{ fontSize: 12, marginTop: 8, cursor: "pointer" }}>
          View as table
        </summary>
        <DataTable
          caption="Daily revenue"
          rows={[...series].reverse()}
          rowKey={(p) => p.date}
          columns={[
            { key: "date", header: "Day", render: (p) => shortDate(p.date) },
            { key: "orders", header: "Orders", align: "right", render: (p) => <span className="adm-num">{p.orders}</span> },
            { key: "revenue", header: "Revenue", align: "right", render: (p) => <span className="adm-num">{money(p.revenue)}</span> },
          ]}
        />
      </details>
    </div>
  );
}

function Bars({ items, format }: { items: { key: string | number; label: string; value: number; href?: string }[]; format: (value: number) => string }) {
  const max = Math.max(...items.map((item) => item.value), 0) || 1;
  return (
    <ul className="adm-bars">
      {items.map((item) => (
        <li key={item.key}>
          <span>{item.href ? <Link href={item.href}>{item.label}</Link> : item.label}</span>
          <span className="adm-num">{format(item.value)}</span>
          <span className="track" aria-hidden="true">
            <span className="fill" style={{ width: `${(item.value / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function OverviewPage({ segments }: AdminPageProps) {
  void segments;
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const query = useAdminQuery(`dashboard:${days}`, () => adminFetch<Dashboard>("/admin/dashboard", { query: { days } }));
  const data = query.data;
  const hasSales = useMemo(() => Boolean(data?.series.some((p) => p.orders > 0)), [data]);

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="How the store is doing"
        actions={
          <div className="adm-range" role="group" aria-label="Date range">
            {RANGES.map((range) => (
              <button key={range} type="button" aria-pressed={days === range} onClick={() => setDays(range)}>
                {range} days
              </button>
            ))}
          </div>
        }
      />
      <ErrorBanner error={query.error} onRetry={query.reload} />
      {!data ? (
        query.loading ? <Loading label="Loading the overview" /> : null
      ) : (
        <>
          <Grid columns={4}>
            <StatTile label="Net revenue" value={money(data.kpis.net_revenue)} delta={data.kpis.net_revenue_delta} />
            <StatTile label="Orders" value={String(data.kpis.orders)} delta={data.kpis.orders_delta} href="/admin/orders" />
            <StatTile label="Average order" value={money(data.kpis.average_order)} delta={data.kpis.average_order_delta} />
            <StatTile label="New customers" value={String(data.kpis.new_customers)} hint={`${data.kpis.units} units sold`} href="/admin/customers" />
          </Grid>

          <Grid columns={3}>
            <Card title={`Revenue, last ${days} days`} className="adm-span-2" actions={<span className="adm-muted" style={{ fontSize: 12 }}>Refunded {money(data.kpis.refunded)} · Discounts {money(data.kpis.discounts)}</span>}>
              {hasSales ? <RevenueChart series={data.series} /> : <EmptyState title="No sales in this period" body="Orders will chart here as they come in." />}
            </Card>
            <Card title="Needs attention">
              {[
                { label: "Orders to fulfil", value: data.queues.to_fulfil, href: "/admin/orders?status=confirmed,processing" },
                { label: "Reviews to moderate", value: data.queues.pending_reviews, href: "/admin/reviews" },
                { label: "Open returns", value: data.queues.open_returns, href: "/admin/returns" },
                { label: "New messages", value: data.queues.new_messages, href: "/admin/inbox" },
              ].map((item) => (
                <Link key={item.label} href={item.href} className="adm-queue">
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                </Link>
              ))}
              <p className="adm-muted" style={{ margin: "12px 0 0", fontSize: 12 }}>
                {data.queues.subscribers} newsletter subscribers
              </p>
            </Card>
          </Grid>

          <Grid columns={2}>
            <Card title="Top products by revenue">
              {data.top_products.length ? (
                <Bars format={money} items={data.top_products.map((p) => ({ key: p.product_id, label: `${p.name} · ${p.units} sold`, value: p.revenue, href: `/admin/products/${p.product_id}` }))} />
              ) : (
                <EmptyState title="No sales yet" />
              )}
            </Card>
            <Card title="Shopper funnel" actions={<span className="adm-muted" style={{ fontSize: 12 }}>Unique visitors</span>}>
              {data.funnel.some((step) => step.visitors) ? (
                <Bars
                  format={(value) => String(value)}
                  items={data.funnel.map((step) => ({
                    key: step.step,
                    label: `${STEP_LABELS[step.step] ?? step.step}${step.rate_from_previous !== null ? ` · ${(step.rate_from_previous * 100).toFixed(0)}% of previous` : ""}`,
                    value: step.visitors,
                  }))}
                />
              ) : (
                <EmptyState title="No visits recorded yet" body="The storefront and app send these events automatically." />
              )}
            </Card>
          </Grid>

          <Grid columns={2}>
            <Card title="Low stock" padded={false} actions={<Link href="/admin/products" className="adm-muted" style={{ fontSize: 12 }}>All products →</Link>}>
              <DataTable
                caption="Variants at or below five units"
                rows={data.low_stock}
                rowKey={(row) => row.variant_id}
                rowHref={(row) => `/admin/products/${row.product_id}`}
                empty="Everything is well stocked."
                columns={[
                  { key: "product", header: "Product", render: (row) => (row.variant ? `${row.product} — ${row.variant}` : row.product) },
                  { key: "sku", header: "SKU", secondary: true, render: (row) => <span className="adm-mono">{row.sku}</span> },
                  { key: "stock", header: "Left", align: "right", render: (row) => <span className="adm-num" style={{ color: row.stock === 0 ? "var(--adm-bad)" : undefined, fontWeight: 600 }}>{row.stock === 0 ? "Sold out" : row.stock}</span> },
                ]}
              />
            </Card>
            <Card title="Discount codes used" padded={false} actions={<Link href="/admin/discounts" className="adm-muted" style={{ fontSize: 12 }}>Manage →</Link>}>
              <DataTable
                caption="Most used discount codes"
                rows={data.top_codes}
                rowKey={(row) => row.code}
                empty="No codes redeemed in this period."
                columns={[
                  { key: "code", header: "Code", render: (row) => <span className="adm-mono">{row.code}</span> },
                  { key: "uses", header: "Uses", align: "right", render: (row) => <span className="adm-num">{row.uses}</span> },
                  { key: "discount", header: "Given", align: "right", render: (row) => <span className="adm-num">{money(row.discount)}</span> },
                ]}
              />
            </Card>
          </Grid>
        </>
      )}
    </>
  );
}
