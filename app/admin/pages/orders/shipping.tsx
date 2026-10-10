"use client";

import { useState, type FormEvent } from "react";
import { adminFetch, money, useAction } from "../../lib/adminApi";
import type { AppConfig, Order } from "../../ui/a-util";
import { Button, Card, ConfirmButton, EmptyState, ErrorBanner, FormError, Loading, TextInput, useToast } from "../../ui/kit";

type Address = { first_name: string; last_name: string; address: string; apartment: string; city: string; region: string; postal_code: string; country: string };
type Rate = { id: string; carrier?: string; service?: string; rate?: string | number; currency?: string; delivery_days?: number | null; est_delivery_days?: number | null };

const REQUIRED: (keyof Address)[] = ["first_name", "last_name", "address", "city", "region", "postal_code", "country"];
const LABELS: Record<keyof Address, string> = {
  first_name: "First name", last_name: "Last name", address: "Street address", apartment: "Apartment, suite (optional)",
  city: "City", region: "State / region", postal_code: "Postal code", country: "Country code",
};

function fromOrder(order: Order): Address {
  const a = order.shipping_address;
  const pick = (key: keyof Address) => String(a[key] ?? "");
  return {
    first_name: pick("first_name"), last_name: pick("last_name"), address: pick("address"), apartment: pick("apartment"),
    city: pick("city"), region: pick("region"), postal_code: pick("postal_code"), country: pick("country"),
  };
}

const rateAmount = (rate: Rate) => (rate.rate === undefined ? null : Number(rate.rate));

/** EasyPost label purchase: quote rates for the order's address and a parcel weight, then buy one. */
export default function ShippingLabel({ order, config, configError, onReload, onChange }: {
  order: Order; config: AppConfig | undefined; configError: Error | null; onReload: () => void; onChange: (next: Order) => void;
}) {
  const toast = useToast();
  const [address, setAddress] = useState<Address>(() => fromOrder(order));
  const [weight, setWeight] = useState("8");
  const [rates, setRates] = useState<Rate[] | null>(null);
  const [picked, setPicked] = useState<string>("");
  const [invalid, setInvalid] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const quote = useAction();
  const buy = useAction();

  if (!config) {
    return (
      <Card title="Shipping label">
        {configError ? <ErrorBanner error={configError} onRetry={onReload} /> : <Loading label="Checking shipping setup" />}
      </Card>
    );
  }
  if (!config.flags.shipping_enabled) {
    return (
      <Card title="Shipping label">
        <EmptyState
          title="Shipping labels need an EasyPost key"
          body="Add EASYPOST_API_KEY to the backend environment and restart it to quote rates and buy labels here. Until then, ship the order yourself and set its status to Shipped."
        />
      </Card>
    );
  }
  const closed = order.status === "cancelled" || order.status === "refunded";
  if (closed) {
    return (
      <Card title="Shipping label">
        <p className="adm-muted a-note">This order is {order.status}, so no label can be bought.</p>
      </Card>
    );
  }
  if (order.label_url && !again) {
    return (
      <Card title="Shipping label" actions={<Button size="sm" variant="ghost" onClick={() => setAgain(true)}>Buy another label</Button>}>
        <p className="a-note">
          A label has been bought for this order.{" "}
          <a href={order.label_url} target="_blank" rel="noreferrer">
            Download the label ↗
          </a>
        </p>
      </Card>
    );
  }

  const getRates = async (event: FormEvent) => {
    event.preventDefault();
    const missing = REQUIRED.filter((key) => !address[key].trim());
    const oz = Number(weight);
    if (missing.length) return setInvalid(`Fill in: ${missing.map((key) => LABELS[key]).join(", ")}.`);
    if (!Number.isFinite(oz) || oz <= 0 || oz > 1120) return setInvalid("Weight must be between 0.1 and 1120 oz.");
    setInvalid(null);
    setRates(null);
    setPicked("");
    const result = await quote.run(() =>
      adminFetch<{ shipment_id: string; rates: Rate[] }>(`/admin/orders/${encodeURIComponent(order.number)}/shipping/rates`, {
        method: "POST",
        json: { to_address: { ...address, apartment: address.apartment.trim() || null }, weight_oz: oz },
      }),
    );
    if (result) {
      const sorted = [...result.rates].sort((a, b) => (rateAmount(a) ?? Infinity) - (rateAmount(b) ?? Infinity));
      setRates(sorted);
      setPicked(sorted[0]?.id ?? "");
    }
  };

  const purchase = async () => {
    const next = await buy.run(() =>
      adminFetch<Order>(`/admin/orders/${encodeURIComponent(order.number)}/shipping/buy`, { method: "POST", json: { rate_id: picked } }),
    );
    if (next) {
      onChange(next);
      setRates(null);
      setAgain(false);
      toast("Label bought. The order is marked shipped and the customer has the tracking link.");
    }
  };

  const selected = rates?.find((rate) => rate.id === picked);
  return (
    <Card title="Shipping label">
      <form className="adm-form" onSubmit={getRates} noValidate>
        <div className="adm-form-row">
          {(Object.keys(LABELS) as (keyof Address)[]).map((key) => (
            <TextInput
              key={key}
              label={LABELS[key]}
              value={address[key]}
              required={REQUIRED.includes(key)}
              onChange={(e) => setAddress((current) => ({ ...current, [key]: e.target.value }))}
              hint={key === "country" ? "Two letters, e.g. US" : undefined}
            />
          ))}
          <TextInput label="Parcel weight (oz)" type="number" inputMode="decimal" min={0.1} max={1120} step={0.1} required value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>
        <FormError message={invalid} />
        <div className="adm-form-actions">
          <Button type="submit" busy={quote.busy}>
            {rates ? "Refresh rates" : "Get rates"}
          </Button>
        </div>
      </form>
      <FormError message={buy.error ?? quote.error} />
      {rates && (
        <div className="a-rates">
          {rates.length ? (
            <fieldset>
              <legend className="sr-only">Choose a rate</legend>
              <table className="adm-table">
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr-only">Select</span>
                    </th>
                    <th scope="col">Carrier</th>
                    <th scope="col">Service</th>
                    <th scope="col" className="is-secondary">
                      Delivery
                    </th>
                    <th scope="col" style={{ textAlign: "right" }}>
                      Price
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rates.map((rate) => {
                    const days = rate.delivery_days ?? rate.est_delivery_days;
                    const id = `rate-${rate.id}`;
                    return (
                      <tr key={rate.id} className="is-clickable" onClick={() => setPicked(rate.id)}>
                        <td>
                          <input id={id} type="radio" name="rate" checked={picked === rate.id} onChange={() => setPicked(rate.id)} />
                        </td>
                        <td>
                          <label htmlFor={id}>{rate.carrier ?? "—"}</label>
                        </td>
                        <td>{rate.service ?? "—"}</td>
                        <td className="is-secondary">{days ? `${days} day${days === 1 ? "" : "s"}` : "—"}</td>
                        <td className="adm-num" style={{ textAlign: "right" }}>
                          {rateAmount(rate) !== null ? money(rateAmount(rate)) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </fieldset>
          ) : (
            <p className="adm-muted a-note">EasyPost returned no rates for this address and weight. Check the address and try again.</p>
          )}
          {selected && (
            <div className="adm-form-actions">
              <span className="adm-muted a-note">Buying charges your EasyPost account, marks the order shipped and emails tracking to the customer.</span>
              <ConfirmButton variant="primary" confirmLabel={`Buy for ${rateAmount(selected) !== null ? money(rateAmount(selected)) : "this rate"}`} onConfirm={purchase} busy={buy.busy}>
                Buy label
              </ConfirmButton>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
