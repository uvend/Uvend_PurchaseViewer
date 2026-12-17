"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { AdminFrame } from "@/app/admin/AdminFrame";
import { SitePending } from "@/components/site-loading";
import { Button } from "@/components/ui/button";
import { controlClass, Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { isJobKind, jobKindLabel, jobKinds, kindLabel, type JobKind } from "@/lib/job-schedule";

type DraftLine = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
};

type SavedQuote = {
  id: string;
  customerName: string;
  customerPhone: string | null;
  address: string;
  kind: JobKind;
  createdAt: string;
  items: { id: string; description: string; quantity: number; unitPrice: number }[];
};

function money(value: number) {
  return `R${value.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function lineTotal(quantity: number, unitPrice: number) {
  return quantity * unitPrice;
}

export default function QuotesPage() {
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [address, setAddress] = useState("");
  const [kind, setKind] = useState<JobKind>("NEW_METER");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [saved, setSaved] = useState<SavedQuote[]>([]);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadQuotes() {
      const response = await fetch("/api/quotes");

      if (cancelled) {
        return;
      }

      if (!response.ok) {
        setReady(true);
        return;
      }

      const data = (await response.json()) as { quotes: SavedQuote[] };

      if (!cancelled) {
        setSaved(data.quotes);
        setReady(true);
      }
    }

    void loadQuotes();

    return () => {
      cancelled = true;
    };
  }, []);

  const draftQuantity = Number(quantity);
  const draftPrice = Number(unitPrice);
  const draftTotal =
    Number.isFinite(draftQuantity) && draftQuantity > 0 && Number.isFinite(draftPrice) && draftPrice >= 0
      ? lineTotal(draftQuantity, draftPrice)
      : 0;
  const total = useMemo(() => lines.reduce((sum, line) => sum + lineTotal(line.quantity, line.unitPrice), 0), [lines]);

  function addLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const qty = Number(quantity);
    const price = Number(unitPrice);

    if (!description.trim() || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
      setMessage("Add a description, a quantity, and a price per unit.");
      return;
    }

    setLines((current) => [
      ...current,
      { id: crypto.randomUUID(), description: description.trim(), quantity: qty, unitPrice: price },
    ]);
    setDescription("");
    setQuantity("1");
    setUnitPrice("");
    setMessage("");
  }

  async function saveQuote() {
    if (!customerName.trim() || !address.trim()) {
      setMessage("Add the customer and the address.");
      return;
    }

    if (lines.length === 0) {
      setMessage("Add at least one line.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerPhone,
          address,
          kind,
          items: lines.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
          })),
        }),
      });
      const data = (await response.json()) as { quote?: SavedQuote; error?: string };

      if (!response.ok || !data.quote) {
        setMessage(data.error || "Could not save the quote.");
        return;
      }

      setSaved((current) => [data.quote as SavedQuote, ...current]);
      setCustomerName("");
      setCustomerPhone("");
      setAddress("");
      setKind("NEW_METER");
      setLines([]);
      setMessage("Quote saved.");
    } catch {
      setMessage("Could not save the quote.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminFrame kicker="Download a saved quote as a PDF." title="Quotes">
      <SitePending pending={!ready} />
      <div className="grid gap-3 rounded-xl border bg-card p-4 text-sm">
        <div>
          <p className="font-medium">{customerName.trim() || "New quote"}</p>
          <p className="text-muted-foreground">{address.trim() || kindLabel(kind)}</p>
          <p className="mt-2 font-medium tabular-nums">Total {money(total)}</p>
        </div>
      </div>

      {message ? <Notice>{message}</Notice> : null}

      <form className="grid gap-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Customer</h2>
          <p className="mt-1 text-sm text-muted-foreground">Who the quote is for, and the kind of job.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="quote-customer">Customer</Label>
          <Input id="quote-customer" onChange={(event) => setCustomerName(event.target.value)} required value={customerName} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="quote-phone">Phone</Label>
          <Input id="quote-phone" onChange={(event) => setCustomerPhone(event.target.value)} value={customerPhone} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="quote-address">Address</Label>
          <Input id="quote-address" onChange={(event) => setAddress(event.target.value)} required value={address} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="quote-kind">Job type</Label>
          <select
            className={controlClass}
            id="quote-kind"
            onChange={(event) => {
              if (isJobKind(event.target.value)) {
                setKind(event.target.value);
              }
            }}
            value={kind}
          >
            {jobKinds.map((option) => (
              <option key={option} value={option}>
                {jobKindLabel[option]}
              </option>
            ))}
          </select>
        </div>
      </form>

      <form className="grid gap-4" onSubmit={addLine}>
        <div>
          <h2 className="text-base font-semibold tracking-tight">Add a line</h2>
          <p className="mt-1 text-sm text-muted-foreground">Quantity times the price per unit is the line total.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="line-description">Description</Label>
          <Input
            id="line-description"
            onChange={(event) => setDescription(event.target.value)}
            placeholder="20mm copper pipe"
            required
            value={description}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="line-quantity">Quantity</Label>
          <Input
            id="line-quantity"
            inputMode="decimal"
            min={0}
            onChange={(event) => setQuantity(event.target.value)}
            required
            value={quantity}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="line-price">Price per unit (R)</Label>
          <Input
            id="line-price"
            inputMode="decimal"
            onChange={(event) => setUnitPrice(event.target.value)}
            placeholder="0.00"
            required
            value={unitPrice}
          />
        </div>
        <p className="text-sm font-medium tabular-nums">Line total {money(draftTotal)}</p>
        <Button type="submit">Add line</Button>
      </form>

      <div className="grid gap-2">
        {lines.map((line) => (
          <article className="grid gap-1 rounded-xl border bg-card p-4 text-sm" key={line.id}>
            <strong>{line.description}</strong>
            <p className="text-muted-foreground tabular-nums">
              {line.quantity} × {money(line.unitPrice)}
            </p>
            <p className="font-medium tabular-nums">{money(lineTotal(line.quantity, line.unitPrice))}</p>
            <Button
              onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}
              type="button"
              variant="outline"
            >
              Remove
            </Button>
          </article>
        ))}
      </div>

      <Button disabled={saving || lines.length === 0} onClick={() => void saveQuote()} type="button">
        {saving ? "Saving..." : "Save quote"}
      </Button>

      {saved.length > 0 ? (
        <div className="grid gap-2">
          <h2 className="text-base font-semibold tracking-tight">Saved quotes</h2>
          {saved.map((quote) => {
            const quoteTotal = quote.items.reduce((sum, item) => sum + lineTotal(item.quantity, item.unitPrice), 0);

            return (
              <article className="grid gap-1 rounded-xl border bg-card p-4 text-sm" key={quote.id}>
                <strong>{quote.customerName}</strong>
                <p className="text-muted-foreground">{kindLabel(quote.kind)}</p>
                <p className="text-muted-foreground">{quote.address}</p>
                <p className="font-medium tabular-nums">Total {money(quoteTotal)}</p>
                <Button asChild size="sm" variant="outline">
                  <a href={`/api/quotes/${quote.id}/pdf`}>Download</a>
                </Button>
              </article>
            );
          })}
        </div>
      ) : null}
    </AdminFrame>
  );
}
