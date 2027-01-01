import { D } from "./model.js";

export const p2 = value => String(value).padStart(2, "0");
export const ymd = date => date.getFullYear() + "-" + p2(date.getMonth() + 1) + "-" + p2(date.getDate());
export const pd = value => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};
export const today = () => ymd(new Date());
export const fileStamp = (date = new Date()) => ymd(date) + "_" + p2(date.getHours()) + "-" + p2(date.getMinutes()) + "-" + p2(date.getSeconds());
export const fmt = value => {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return day + "/" + month + "/" + year;
};
export const add = (value, amount) => {
  const date = pd(value);
  date.setDate(date.getDate() + amount);
  return ymd(date);
};
export const isYmd = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && add(value, 0) === value;
export const diffDays = (from, to) => Math.round((pd(to) - pd(from)) / 864e5);
export const dname = value => pd(value).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
export const j = (...values) => values.filter(Boolean).join(" · ");
export const ws = () => D.settings.weekStart === "Sunday" ? 0 : 1;
export const weekStart = value => {
  const date = pd(value);
  return add(value, -((date.getDay() - ws() + 7) % 7));
};
export const prevMo = value => {
  const [year, month] = value.split("-").map(Number);
  const date = new Date(year, month - 2, 1);
  return date.getFullYear() + "-" + p2(date.getMonth() + 1);
};
