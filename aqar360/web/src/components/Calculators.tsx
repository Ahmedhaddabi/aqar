"use client";

import Link from "next/link";
import { useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import { RialSign } from "@/components/site/art";

type T = Dictionary["pages"]["calculators"];

/** Monthly payment of a loan: P·r / (1 − (1 + r)^−n), or P / n without interest. */
export function monthlyPayment(principal: number, yearlyRatePct: number, years: number) {
  const n = Math.round(years * 12);
  const r = yearlyRatePct / 100 / 12;
  if (principal <= 0 || n <= 0) return 0;
  return r === 0 ? principal / n : (principal * r) / (1 - (1 + r) ** -n);
}

/** The loan a monthly payment can carry (the inverse of monthlyPayment). */
export function loanFor(payment: number, yearlyRatePct: number, years: number) {
  const n = Math.round(years * 12);
  const r = yearlyRatePct / 100 / 12;
  if (payment <= 0 || n <= 0) return 0;
  return r === 0 ? payment * n : (payment * (1 - (1 + r) ** -n)) / r;
}

const num = (v: string) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);

function Field({ label, value, onChange, step = "any", suffix }: { label: string; value: string; onChange: (v: string) => void; step?: string; suffix: React.ReactNode }) {
  return (
    <label className="lbl">{label}
      <div className="u"><input className="in" type="number" inputMode="decimal" min={0} step={step} value={value} dir="ltr"
        onChange={(e) => onChange(e.target.value)} /><em>{suffix}</em></div>
    </label>
  );
}

/** Three calculators as a timeline (approved design): what can I afford, the monthly mortgage, the rental yield. */
export function Calculators({ lang, t, u }: { lang: Locale; t: T; u: Dictionary["ui"] }) {
  const fmt = (v: number, digits = 0) => new Intl.NumberFormat(lang === "ar" ? "ar-OM" : "en-GB", { maximumFractionDigits: digits }).format(v);
  const omrLabel = lang === "ar" ? "ريال عماني" : "Omani rial";
  const omr = <RialSign label={omrLabel} />;
  const money = (v: number) => <span className="cur"><RialSign label={omrLabel} />{fmt(v)}</span>;
  // Mortgage
  const [price, setPrice] = useState("120000");
  const [downPct, setDownPct] = useState("20");
  const [rate, setRate] = useState("5.5");
  const [years, setYears] = useState("25");
  const loan = num(price) * (1 - Math.min(num(downPct), 100) / 100);
  const pay = monthlyPayment(loan, num(rate), num(years));
  const totalInterest = Math.max(0, pay * Math.round(num(years) * 12) - loan);
  // Affordability
  const [income, setIncome] = useState("1500");
  const [debts, setDebts] = useState("0");
  const [share, setShare] = useState("50");
  const [savings, setSavings] = useState("25000");
  const room = Math.max(0, (num(income) * Math.min(num(share), 100)) / 100 - num(debts));
  const maxLoan = loanFor(room, num(rate), num(years));
  const maxPrice = maxLoan + num(savings);
  // Rental yield
  const [yPrice, setYPrice] = useState("120000");
  const [rent, setRent] = useState("550");
  const [costs, setCosts] = useState("600");
  const [empty, setEmpty] = useState("1");
  const gross = num(yPrice) ? ((num(rent) * 12) / num(yPrice)) * 100 : 0;
  const income2 = num(rent) * Math.max(0, 12 - Math.min(num(empty), 12)) - num(costs);
  const net = num(yPrice) ? (income2 / num(yPrice)) * 100 : 0;
  const find = (budget: number) => `/${lang}/find-me-a-property?purpose=Buy&budget_max=${Math.round(budget)}`;
  const findText = (v: number) => t.findAt.replace("{v}", fmt(v)).replace(" OMR", lang === "ar" ? "" : " OMR");

  const step = (n: number, title: string, lede: string, fields: React.ReactNode, result: React.ReactNode) => (
    <div className="step">
      <span className="dot">{fmt(n)}</span>
      <div className="when">{u.calcWhen[n - 1]}</div>
      <h3>{title}</h3>
      <p className="lede">{lede}</p>
      <div className="sc"><div className="cfields">{fields}</div><div className="res" aria-live="polite">{result}</div></div>
    </div>
  );

  return (
    <div className="tl">
      {step(1, t.afford, t.affordIntro, <>
        <Field label={t.income} value={income} onChange={setIncome} suffix={omr} />
        <Field label={t.debts} value={debts} onChange={setDebts} suffix={omr} />
        <Field label={t.share} value={share} onChange={setShare} suffix="%" />
        <Field label={t.savings} value={savings} onChange={setSavings} suffix={omr} />
      </>, <>
        <small>{t.maxPrice}</small><b dir="ltr">{money(maxPrice)}</b>
        <span>{t.maxLoan} {money(maxLoan)} · {t.payment} {money(room)}</span>
        <span className="note2">{t.usesRate.replace("{rate}", fmt(num(rate), 2)).replace("{years}", fmt(num(years)))}</span>
        <Link className="more" href={find(maxPrice)}>{findText(maxPrice)}</Link>
      </>)}
      {step(2, t.mortgage, t.mortgageIntro, <>
        <Field label={t.price} value={price} onChange={setPrice} suffix={omr} />
        <Field label={t.downPayment} value={downPct} onChange={setDownPct} suffix="%" />
        <Field label={t.rate} value={rate} onChange={setRate} suffix="%" />
        <Field label={t.years} value={years} onChange={setYears} step="1" suffix={u.years} />
      </>, <>
        <small>{t.monthly}</small><b dir="ltr">{money(pay)}</b>
        <span>{t.loanAmount} {money(loan)} · {t.totalInterest} {money(totalInterest)}</span>
        <Link className="more" href={find(num(price))}>{findText(num(price))}</Link>
      </>)}
      {step(3, t.yieldTitle, t.yieldIntro, <>
        <Field label={t.price} value={yPrice} onChange={setYPrice} suffix={omr} />
        <Field label={t.rent} value={rent} onChange={setRent} suffix={omr} />
        <Field label={t.costs} value={costs} onChange={setCosts} suffix={omr} />
        <Field label={t.empty} value={empty} onChange={setEmpty} step="1" suffix={u.months} />
      </>, <>
        <small>{t.netYield}</small><b dir="ltr">{fmt(net, 1)}%</b>
        <span>{t.grossYield} {fmt(gross, 1)}% · {t.yearlyIncome} {money(income2)}</span>
        <Link className="more" href={`/${lang}/market-my-property?request_type=Let`}>{t.letIt}</Link>
      </>)}
    </div>
  );
}
